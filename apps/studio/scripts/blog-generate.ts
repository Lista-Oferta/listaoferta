/**
 * Blog automático (GitHub Actions, .github/workflows/blog-auto.yml; o Studio dispara na hora configurada).
 *
 * 1. Assunto: o informado no "Gerar agora", senão o 1º da fila do Studio, senão a IA escolhe pelo catálogo.
 * 2. Planejamento (IA): palavra-chave principal INÉDITA (nunca repete as do blog), secundárias, busca de produtos.
 * 3. Produtos: só os que passam nas regras do blog (ativos, com foto) — /api/feed/blog/produtos. Sem 3 produtos, troca o tema.
 * 4. Texto (IA): mín. 1.200 palavras, 5–8 H2, FAQ, title ≤ 60, description 120–155, palavra-chave no H1/title/description/1º parágrafo.
 * 5. Fotos de banco gratuito (Pexels; sem chave, Openverse), em WebP no Storage do Supabase, com crédito do autor.
 * 6. Grava pelo site (POST /api/feed/blog, que confere as regras de SEO de novo) e tira o assunto da fila.
 *
 * Variáveis: STUDIO_TOKEN, FEED_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY (ou outra IA de
 * worker/ai/providers.ts), PEXELS_API_KEY (opcional). Uso: tsx scripts/blog-generate.ts [--force] [--topic="..."] [--dry-run]
 */
import { existsSync, readFileSync } from "node:fs";
import { photoKeys, searchPhotos, storePhoto } from "./blog-photos";
import { generateText, Output } from "ai";
import { z } from "zod";
import { textModels, type ModelChoice } from "../worker/ai/providers";
import type { Env } from "../worker/env";
import { DEFAULT_BLOG, type BlogConfig, type Brand } from "../shared/types";

// ---------- ambiente
const vars: Record<string, string> = {};
if (existsSync(".dev.vars")) for (const l of readFileSync(".dev.vars", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0) vars[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, ""); }
const env = (k: string) => (process.env[k] ?? vars[k] ?? "").replace(/[^\x21-\x7E]/g, "");
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DRY = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--force") || env("FORCE") === "true";
const STUDIO = (env("STUDIO_URL") || "https://listaoferta-studio.listaoferta-web.workers.dev").replace(/\/$/, "");
const SUPA = env("SUPABASE_URL").replace(/\/$/, "");
const MIN_WORDS = 1200;
const log = (...a: unknown[]) => console.log("[blog]", ...a);

async function http<T>(url: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: { ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(`${url.replace(/\?.*/, "")}: ${j.error ?? res.status}`);
  return j;
}
const studio = <T>(path: string, init: RequestInit = {}) => http<T>(`${STUDIO}/api/${path}`, { ...init, token: env("STUDIO_TOKEN") });

// ---------- texto
export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const STOP = new Set("de da do das dos e o a os as em para por com sem um uma no na nos nas qual quais como melhor melhores mais 2026 2027".split(" "));
const tokens = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 2 && !STOP.has(w)));
/** Parecida demais com uma palavra-chave já usada (mesmas palavras importantes)? */
function tooSimilar(kw: string, used: string[]) {
  const a = tokens(kw);
  if (!a.size) return null;
  for (const u of used) {
    const b = tokens(u);
    if (norm(u) === norm(kw)) return u;
    const inter = [...a].filter((x) => b.has(x)).length;
    if (b.size && inter / Math.min(a.size, b.size) >= 0.8 && Math.abs(a.size - b.size) <= 1) return u;
  }
  return null;
}
export function countWords(body: string) {
  return body
    .split(/\r?\n/)
    .filter((l) => !/^::[a-z-]+\{.*\}\s*$/.test(l.trim()))
    .join(" ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\]\([^)]*\)/g, " ")
    .replace(/[#*_`>|[\]()-]/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\d]/u.test(w)).length;
}
/** Palavras de produto infantil (saem dos blocos quando o post não é sobre criança). */
const KIDS_WORDS = "infantil,kids,juvenil,bebe,baby,menino,menina,crianca,colorir,atividades,brinquedo";
const attr = (v: string | number) => String(v).replace(/["\n\r{}]/g, " ").trim();

// ---------- IA (mesma fila do Studio: Gemini → Groq → OpenRouter → OpenAI)
const aiEnv = Object.fromEntries(["AI_PROVIDERS", "GEMINI_API_KEY", "GEMINI_MODEL", "GROQ_API_KEY", "GROQ_MODEL", "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "OPENAI_API_KEY", "OPENAI_MODEL"].map((k) => [k, env(k) || undefined])) as unknown as Env;
const MODELS: ModelChoice[] = textModels(aiEnv);
if (!MODELS.length) throw new Error("nenhuma IA configurada (GEMINI_API_KEY, GROQ_API_KEY…)");

async function ai<T>(schema: z.ZodType<T>, system: string, prompt: string, temperature = 0.7): Promise<T> {
  let last = "";
  for (const m of MODELS) {
    try {
      const { output } = await generateText({
        model: m.get(),
        system,
        prompt,
        output: Output.object({ schema }),
        temperature,
        maxRetries: 1,
        maxOutputTokens: 16_000,
        timeout: 240_000,
        ...(m.provider === "gemini" ? { providerOptions: { google: { thinkingConfig: { thinkingLevel: "low" } } } } : m.providerOptions ? { providerOptions: m.providerOptions as never } : {}),
      });
      if (!output) throw new Error("resposta vazia");
      log(`IA: ${m.provider}/${m.model}`);
      return output as T;
    } catch (e) {
      last = `${m.provider}/${m.model}: ${(e as Error).message.slice(0, 160)}`;
      log(`IA falhou (${last}), tentando a próxima`);
    }
  }
  throw new Error(`todas as IAs falharam (${last})`);
}

const RULES = `Você escreve para o blog do ListaOferta (www.listaoferta.com.br), comparador de preços e cupons do Brasil.
Regras fixas:
- Português do Brasil, natural e útil. Nunca termos de Portugal (use celular, tela, usuário, tênis, geladeira, baixar, time, "talvez").
- Público: quem quer comprar bem e pagar menos. Tom próximo, direto, sem exageros e sem clickbait.
- Nada de comida, bebida, remédio, medicamento ou suplemento.
- Não invente especificações de modelos específicos nem preços exatos (os preços aparecem ao vivo nos blocos do site).
- Conteúdo original, com critérios práticos de escolha, prós e contras, erros comuns, faixas de preço e dicas de economia.
- SEO: palavra-chave principal no H1, no title, na description e na 1ª frase; secundárias espalhadas nos H2 e no texto, sem repetição forçada.`;

// ---------- produtos (regras do blog: ativos e com foto)
interface Item { slug: string; title: string; price: number; stores: string[]; offers: number; discount: number }
async function products(q: string, categoria?: string, de?: number, ate?: number) {
  const qs = new URLSearchParams({ q });
  if (categoria) qs.set("categoria", categoria);
  if (de) qs.set("de", String(de));
  if (ate) qs.set("ate", String(ate));
  return (await http<{ items: Item[] }>(`${SITE}/api/feed/blog/produtos?${qs}`, { token: env("FEED_TOKEN") })).items;
}

// ---------- 0. contexto
const { brand } = await studio<{ brand: Brand }>("marca");
const cfg: BlogConfig = { ...DEFAULT_BLOG, ...(brand.blog ?? {}) };
const SITE = (env("SITE_URL") || brand.source?.baseUrl || "https://www.listaoferta.com.br").replace(/\/$/, "");
const ctx = await http<{ keywords: string[]; titles: string[]; categories: { slug: string; path: string; name: string; products: number; root: string }[]; posts: { publish_at: string; status: string }[] }>(`${SITE}/api/feed/blog`, { token: env("FEED_TOKEN") });

const todayBrt = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
if (!cfg.enabled && !FORCE) {
  log("blog automático desligado no Studio.");
  process.exit(0);
}
const inputTopic = (arg("topic") ?? process.env.TOPIC ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
const queueTopic = !inputTopic ? cfg.topics[0] : undefined;
const topic = inputTopic || queueTopic || "";
if (!topic && !cfg.autoTopics) {
  log("fila de assuntos vazia e assuntos automáticos desligados.");
  process.exit(0);
}
log(`assunto: ${topic || "(automático)"} · ${ctx.keywords.length} palavras-chave já usadas`);

// ---------- 1. planejamento + 2. produtos
// personas do site (as mesmas dos "Destaques do dia" da home)
const PERSONA_KEYS = ["ela-30", "gamer", "ela-50", "ele-30-50"] as const;
const PERSONAS_TXT = `ela-30: mulher de 30 anos (cabelo, beleza, maquiagem, perfume, tênis de marca, smartwatch, fone, bolsa)
gamer: homem gamer de 23 a 40 (jogos, consoles, headset, mouse, teclado, controle, cadeira e monitor gamer)
ela-50: mulher 50+ (livros, roupas, air fryer e eletro de cozinha, cama/mesa/banho, panelas)
ele-30-50: homem de 30 a 50 (TV, eletro, carro, ferramentas, tênis de marca, smartwatch)`;
/** Tipos campeões de cada persona: completam um post de vários produtos (presentes) quando a IA deu só 1 tipo à persona. */
const PERSONA_FALLBACK: Record<(typeof PERSONA_KEYS)[number], { name: string; searchQuery: string; siteCategory: string }[]> = {
  "ela-30": [
    { name: "Perfumes para ela", searchQuery: "perfume", siteCategory: "perfumes" },
    { name: "Maquiagem", searchQuery: "kit maquiagem", siteCategory: "maquiagem" },
    { name: "Para o cabelo", searchQuery: "escova secadora", siteCategory: "cabelos" },
  ],
  gamer: [
    { name: "Headsets gamer", searchQuery: "headset gamer", siteCategory: "" },
    { name: "Mouses gamer", searchQuery: "mouse gamer", siteCategory: "" },
    { name: "Teclados gamer", searchQuery: "teclado gamer", siteCategory: "" },
  ],
  "ela-50": [
    { name: "Livros", searchQuery: "livro", siteCategory: "literatura" },
    { name: "Air fryers", searchQuery: "air fryer", siteCategory: "" },
    { name: "Cama, mesa e banho", searchQuery: "jogo de cama", siteCategory: "cama-mesa-banho" },
  ],
  "ele-30-50": [
    { name: "Ferramentas", searchQuery: "furadeira", siteCategory: "" },
    { name: "Smartwatches", searchQuery: "smartwatch", siteCategory: "smartwatches" },
    { name: "Tênis masculinos", searchQuery: "tenis masculino", siteCategory: "" },
  ],
};
const PLAN = z.object({
  keyword: z.string().describe("palavra-chave principal, 2 a 5 palavras, como as pessoas buscam no Google (cauda longa), minúsculas"),
  keywords: z.array(z.string()).describe("4 a 6 palavras-chave secundárias relacionadas"),
  category: z.enum(["guias", "comparativos", "datas", "cupons"]),
  searchQuery: z.string().describe("termo curto para buscar os produtos no site, ex.: 'air fryer', 'headset gamer'"),
  siteCategory: z.string().describe("slug de uma categoria da lista, ou vazio"),
  priceMin: z.number().describe("preço mínimo para cortar acessórios (0 se não precisar)"),
  priceMax: z.number().describe("preço máximo (0 se não precisar)"),
  imageQuery: z.string().describe("tema AMPLO em INGLÊS para foto de banco de imagens, 1 a 2 palavras, a cena/estilo de vida e não o produto (ex.: headset → 'gamer'; air fryer → 'kitchen cooking'; tênis → 'running'; presentes → 'christmas gifts'). Futebol é SEMPRE 'soccer' (nunca 'football', que é futebol americano)"),
  imageQueryAlt: z.string().describe("outro tema amplo em INGLÊS, 1 palavra (ex.: 'gaming', 'food', 'sport', 'shopping')"),
  angle: z.string().describe("ângulo do post em 1 frase (o que o leitor vai aprender)"),
  mix: z.boolean().describe("true se o tema junta VÁRIOS tipos de produto (presentes, Natal, amigo secreto, datas, 'achadinhos'); false se é sobre um produto só (tênis, air fryer, headset)"),
  personas: z
    .array(z.enum(PERSONA_KEYS))
    .describe("personas do site que combinam com o tema (1 a 4). Presente de Natal/amigo secreto: várias; tema bem específico (ex.: headset gamer): só a que compra aquilo"),
  groups: z
    .array(
      z.object({
        persona: z.enum(PERSONA_KEYS).describe("para qual persona é este tipo de produto"),
        name: z.string().describe("título curto do bloco, ex.: 'Perfumes para ela', 'Periféricos para o gamer', 'Tênis masculinos'"),
        searchQuery: z.string().describe("termo CURTO de busca no site (1 a 2 palavras), adaptado à persona, ex.: 'perfume', 'livro', 'tenis feminino', 'mouse gamer'"),
        siteCategory: z.string().describe("slug da categoria da lista que corresponde (ex.: perfumes), ou vazio"),
      }),
    )
    .describe(
      "TIPOS DE PRODUTO que se encaixam no tema, cruzados com as personas escolhidas. Tema com vários produtos (mix): NO MÍNIMO 2 tipos por persona (ex.: Natal → ela 30: perfume, kit maquiagem; gamer: headset, jogo PS5; ela 50+: livro, air fryer; ele 30–50: ferramenta, tênis). Tema de um produto só (ex.: tênis) e várias personas: o MESMO produto adaptado a cada persona (tênis feminino, tênis masculino, tênis de corrida). Tema de um produto só e 1 persona: lista vazia. Presentes: nunca só cozinha/utilidades.",
    ),
});
type Plan = z.infer<typeof PLAN>;

const catList = ctx.categories.map((c) => `${c.slug} (${c.name}, ${c.root}, ${c.products} produtos)`).join("\n");
let plan: Plan | null = null;
let items: Item[] = [];
let feedback = "";
let groupFacts: Item[] = [];
for (let attempt = 1; attempt <= 4 && !plan; attempt++) {
  const p = await ai(
    PLAN,
    RULES,
    `${topic ? `Assunto pedido: "${topic}".` : "Escolha você um assunto com boa busca no Google e que venda bem no Brasil agora (época do ano, presentes, casa, tecnologia, moda, beleza…), usando as categorias com mais produtos."}
Data de hoje: ${todayBrt}.
Personas do site:
${PERSONAS_TXT}

Categorias do site (slug, nome, principal, quantidade):
${catList}

Palavras-chave JÁ USADAS no blog (proibido repetir ou fazer variação quase igual):
${ctx.keywords.join(" | ") || "(nenhuma)"}
${feedback ? `\nATENÇÃO, a tentativa anterior foi recusada: ${feedback}` : ""}`,
    0.9,
  );
  p.keyword = norm(p.keyword).replace(/\s+/g, " ");
  const dup = tooSimilar(p.keyword, ctx.keywords);
  if (dup) {
    feedback = `a palavra-chave "${p.keyword}" é igual ou parecida demais com "${dup}", já usada. Escolha outra.`;
    log(`recusado: ${feedback}`);
    continue;
  }
  const cat = ctx.categories.some((c) => c.slug === p.siteCategory) ? p.siteCategory : undefined;
  items = await products(p.searchQuery, cat, p.priceMin || undefined, p.priceMax || undefined);
  if (items.length < 3 && cat) items = await products(p.searchQuery, undefined, p.priceMin || undefined, p.priceMax || undefined);
  if (items.length < 3) {
    feedback = `a busca "${p.searchQuery}" achou só ${items.length} produto(s) ativo(s) com foto no site. Escolha um tema com produtos no catálogo.`;
    log(`recusado: ${feedback}`);
    continue;
  }
  if (!cat) p.siteCategory = "";
  // tipos de produto x personas: cada tipo vira um bloco (só os que têm produtos no site),
  // até 3 por persona, intercalando as personas (ela 30, gamer, ela 50+, ele 30–50)
  const valid: Plan["groups"] = [];
  const tryGroup = async (g: Plan["groups"][number]) => {
    if (valid.length >= 12 || valid.some((x) => norm(x.searchQuery) === norm(g.searchQuery))) return;
    const gcat = ctx.categories.some((c) => c.slug === g.siteCategory) ? g.siteCategory : "";
    // a busca como veio; se achar pouco, versões mais curtas: 1ª + última palavra ("tenis corrida masculino" → "tenis masculino")
    // e depois sem a última ("tenis corrida"), pulando termos que outro bloco já usa
    const words = g.searchQuery.trim().split(/\s+/).filter((w) => !/^(de|da|do|para|com|e)$/i.test(w));
    const tries = [...new Set([g.searchQuery.trim(), ...(words.length > 2 ? [`${words[0]} ${words.at(-1)}`] : []), ...words.slice(0, -1).map((_, i, a) => a.slice(0, a.length - i).join(" ")).filter((q) => q.includes(" "))])];
    for (const q of tries) {
      if (q !== g.searchQuery.trim() && valid.some((x) => norm(x.searchQuery) === norm(q))) continue;
      let found = gcat ? await products(q, gcat, p.priceMin || undefined, p.priceMax || undefined).catch(() => []) : [];
      let cat = gcat;
      if (found.length < 3) (found = await products(q, undefined, p.priceMin || undefined, p.priceMax || undefined).catch(() => [])), (cat = "");
      if (found.length >= 3) {
        valid.push({ ...g, searchQuery: q, siteCategory: cat });
        groupFacts.push(...found.slice(0, 3));
        return;
      }
    }
    log(`tipo sem produtos: "${g.searchQuery}"`);
  };
  for (const g of p.groups ?? []) await tryGroup(g);
  // tema de vários produtos: cada persona com pelo menos 2 tipos (completa com os campeões dela)
  if (p.mix) {
    for (const k of p.personas) {
      for (const f of PERSONA_FALLBACK[k]) {
        if (valid.filter((g) => g.persona === k).length >= 2) break;
        await tryGroup({ persona: k, ...f });
      }
    }
  }
  const byPersona = PERSONA_KEYS.map((k) => valid.filter((g) => g.persona === k).slice(0, 3));
  const mixed: Plan["groups"] = [];
  for (let i = 0; i < 3; i++) for (const list of byPersona) if (list[i] && mixed.length < 8) mixed.push(list[i]!);
  p.groups = mixed.length >= 2 ? mixed : [];
  log(`personas: ${p.personas.join(", ")} · blocos: ${p.groups.map((g) => `${g.name} [${g.searchQuery}]`).join(" | ") || "(um só produto)"}`);
  plan = p;
}
if (!plan) throw new Error(`não achei um tema válido: ${feedback}`);
log(`palavra-chave: "${plan.keyword}" · ${items.length} produtos · busca "${plan.searchQuery}"`);
if (process.argv.includes("--plan-only")) process.exit(0); // teste: só o planejamento

// ---------- 3. texto
const ARTICLE = z.object({
  title: z.string().describe("H1, 40 a 90 caracteres, começa pela palavra-chave ou a contém por inteiro"),
  seoTitle: z.string().describe("<title> do Google: 45 a 58 caracteres, com a palavra-chave por inteiro, atrativo"),
  description: z.string().describe("meta description: 125 a 155 caracteres, com a palavra-chave por inteiro e um convite ao clique"),
  intro: z.string().describe("2 parágrafos em Markdown (sem título); a 1ª frase contém a palavra-chave exata"),
  sections: z
    .array(z.object({ h2: z.string(), body: z.string().describe("Markdown: parágrafos, listas, tabelas e ### subtítulos; 180 a 300 palavras") }))
    .describe("6 a 8 seções"),
  conclusion: z.string().describe("parágrafo final (sem título), com chamada para comparar preços no ListaOferta"),
  faq: z.array(z.object({ q: z.string(), a: z.string().describe("resposta de 2 a 4 frases") })).describe("4 a 6 perguntas que as pessoas fazem no Google"),
  coverAlt: z.string().describe("texto alternativo da foto de capa, descritivo, até 120 caracteres"),
  tags: z.array(z.string()).describe("3 a 6 etiquetas curtas"),
});
type Article = z.infer<typeof ARTICLE>;

const facts = (plan.groups.length ? groupFacts : items).slice(0, 18).map((i) => `- ${i.title} · a partir de R$ ${i.price.toFixed(2).replace(".", ",")} · ${i.offers} oferta(s) · ${i.stores.slice(0, 3).join(", ")}`).join("\n");
const relCat = ctx.categories.find((c) => c.slug === plan!.siteCategory);
const writePrompt = (extra = "") => `Escreva um post completo para o blog.
Palavra-chave principal (use exatamente assim): "${plan!.keyword}"
Secundárias: ${plan!.keywords.join(", ")}
Tipo: ${plan!.category} · Ângulo: ${plan!.angle}
${plan!.groups.length ? `Personas do post: ${plan!.personas.join(", ")}. Tipos de produto (fale de TODOS, com dicas para cada perfil): ${plan!.groups.map((g) => g.name).join(", ")}` : ""}
Produtos reais do site hoje (só para você entender a faixa de preço e os modelos; os blocos com preços ao vivo entram sozinhos no post):
${facts}
${relCat ? `Categoria do site: ${relCat.name} (link interno: /${relCat.path})` : ""}

Estrutura: introdução, 6 a 8 seções H2 (ex.: como escolher, o que observar, faixas de preço, mais barato x mais completo, erros comuns, quando comprar mais barato, cuidados/manutenção), conclusão e FAQ.
Tamanho: o texto todo (introdução + seções + conclusão) precisa ter NO MÍNIMO 1.500 palavras.
Use pelo menos 1 lista e 1 tabela em Markdown. ${relCat ? `Inclua 1 link interno em Markdown para [${relCat.name}](/${relCat.path}).` : ""}
Não use # nem ## dentro de "body" (o H2 vem do campo h2); use ### para subtítulos.
${plan!.category === "cupons" ? 'Ao falar de cupons, inclua a frase "Sujeito a disponibilidade do lote de cupons."' : ""}${extra}`;

let art = await ai(ARTICLE, RULES, writePrompt());

const img = (alt: string, url: string, credit: string) => `![${alt.replace(/[[\]]/g, "")}](${url} "Foto: ${credit.replace(/"/g, "")}")`;
function assemble(a: Article, inline: { url: string; alt: string; credit: string }[] = []) {
  const p = plan!;
  // regra: post que não é sobre criança não mostra produto infantil
  const kids = /crianc|infantil|kids|bebe|menin|escolar|juvenil|dia das criancas/.test(norm(`${p.keyword} ${topic} ${p.angle}`));
  const range = `${p.priceMin ? ` de="${p.priceMin}"` : ""}${p.priceMax ? ` ate="${p.priceMax}"` : ""}${kids ? "" : ` excluir="${KIDS_WORDS}"`}`;
  const q = `busca="${attr(p.searchQuery)}"${p.siteCategory ? ` categoria="${attr(p.siteCategory)}"` : ""}${range}`;
  const ate = p.priceMax ? ` até R$ ${p.priceMax}` : "";
  // tipos x personas: o 1º tipo vai no "mais barato x mais completo", os outros ganham 1 bloco cada (perfume, livro, beleza...) espalhados pelo texto, 4 produtos cada
  const gq = (g: Plan["groups"][number]) => `busca="${attr(g.searchQuery)}"${g.siteCategory ? ` categoria="${attr(g.siteCategory)}"` : ""}${range}`;
  const groupBlocks = p.groups.slice(1).map((g) => `::ofertas{${gq(g)} limite="4" titulo="${attr(`${g.name}${ate}`)}"}`);
  const out: string[] = [a.intro.trim(), ""];
  a.sections.forEach((s, i) => {
    out.push(`## ${s.h2.replace(/^#+\s*/, "").trim()}`, "", s.body.replace(/^#{1,2}\s/gm, "### ").trim(), "");
    if (i === 0 && inline[0]) out.push(img(inline[0].alt, inline[0].url, inline[0].credit), "");
    if (i === 1) out.push(`::barato-e-completo{${p.groups[0] ? gq(p.groups[0]) : q}}`, "");
    if (i === 3 && inline[1]) out.push(img(inline[1].alt, inline[1].url, inline[1].credit), "");
    if (p.groups.length) {
      // a partir da 2ª seção, 1 tipo de presente por seção; o que sobrar entra na última
      if (i >= 1) out.push(...(i === a.sections.length - 1 ? groupBlocks.splice(0) : groupBlocks.splice(0, 1)).flatMap((b) => [b, ""]));
    } else if (i === Math.min(4, a.sections.length - 1)) out.push(`::ofertas{${q} ordem="desconto" limite="6" titulo="${attr(`Ofertas de ${p.searchQuery} hoje`)}"}`, "");
  });
  out.push("## Vale a pena?", "", a.conclusion.trim(), "");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// mínimo de palavras (com folga: meta 1.350): aprofunda UMA SEÇÃO POR VEZ, começando pela mais curta
const TARGET = MIN_WORDS + 150;
const SECTION = z.object({ body: z.string().describe("seção reescrita em Markdown, 280 a 380 palavras, com ### subtítulos, lista ou tabela") });
for (let round = 0; round < 12 && countWords(assemble(art)) < TARGET; round++) {
  const w = countWords(assemble(art));
  const idx = art.sections.map((sec, k) => [k, countWords(sec.body)] as const).sort((a, b) => a[1] - b[1])[0]![0];
  const sec = art.sections[idx]!;
  log(`texto com ${w} palavras: aprofundando a seção "${sec.h2}" (${countWords(sec.body)} palavras)`);
  try {
    const out = await ai(
      SECTION,
      RULES,
      `Post sobre "${plan.keyword}" (${plan.angle}). Reescreva e APROFUNDE esta seção para 280 a 380 palavras, com exemplos práticos, critérios objetivos e, se fizer sentido, uma lista ou tabela. Não use # nem ##; use ### para subtítulos. Não repita o que já está nas outras seções (${art.sections.map((x) => x.h2).join("; ")}).

## ${sec.h2}
${sec.body}`,
      0.6,
    );
    if (countWords(out.body) <= countWords(sec.body)) break;
    art.sections[idx] = { h2: sec.h2, body: out.body };
  } catch (e) {
    log(`não deu para aprofundar: ${(e as Error).message}`);
    break;
  }
}
if (countWords(assemble(art)) < MIN_WORDS) throw new Error(`texto ficou com ${countWords(assemble(art))} palavras (mínimo ${MIN_WORDS}); nada publicado`);

// limites de caracteres (title 30–60, description 110–160) e palavra-chave presente
const has = (s: string) => norm(s).includes(norm(plan.keyword));
function fixMeta(a: Article) {
  const cut = (s: string, max: number) => (s.length <= max ? s : s.slice(0, max + 1).replace(/\s+\S*$/, "").replace(/[\s,;:–-]+$/, ""));
  a.title = cut(a.title.trim(), 110);
  a.seoTitle = cut(a.seoTitle.trim(), 60);
  a.description = cut(a.description.trim(), 158);
  if (!/[.!?]$/.test(a.description) && a.description.length < 158) a.description += ".";
}
for (let i = 0; i < 2; i++) {
  fixMeta(art);
  const firstSentence = art.intro.split(/(?<=[.!?])\s/)[0] ?? "";
  const bad = [
    art.seoTitle.length < 30 && "title curto",
    art.description.length < 115 && "description curta",
    !has(art.title) && "palavra-chave fora do H1",
    !has(art.seoTitle) && "palavra-chave fora do title",
    !has(art.description) && "palavra-chave fora da description",
    !has(firstSentence) && "palavra-chave fora da 1ª frase",
  ].filter(Boolean);
  if (!bad.length) break;
  log(`ajustando: ${bad.join(", ")}`);
  const META = z.object({ title: z.string(), seoTitle: z.string(), description: z.string(), firstSentence: z.string() });
  const m = await ai(META, RULES, `Palavra-chave: "${plan.keyword}". Reescreva respeitando os limites e com a palavra-chave EXATA em todos:
- title (H1): 40 a 90 caracteres. Atual: ${art.title}
- seoTitle: 45 a 58 caracteres. Atual: ${art.seoTitle}
- description: 125 a 155 caracteres. Atual: ${art.description}
- firstSentence: nova 1ª frase da introdução com a palavra-chave. Atual: ${firstSentence}`, 0.4);
  art.title = m.title;
  art.seoTitle = m.seoTitle;
  art.description = m.description;
  art.intro = art.intro.replace(firstSentence, m.firstSentence);
}

// ---------- 4. fotos
const slug = norm(plan.keyword).replace(/\s+/g, "-").slice(0, 80);
// nunca repetir foto: as já usadas no blog (lista do Studio, blog.usedPhotos)
const usedPhotos = new Set<string>(cfg.usedPhotos ?? []);
const photos = await searchPhotos([plan.imageQuery, plan.imageQueryAlt], 3, log, usedPhotos);
log(`${photos.length} foto(s)`);
const stamp = Date.now().toString(36);
const cover = photos[0] ? await storePhoto(photos[0], `${slug}/${stamp}-capa.webp`, 1200, 630, DRY).catch(() => null) : null;
const inline: { url: string; alt: string; credit: string }[] = [];
for (const [n, ph] of photos.slice(1).entries()) {
  const url = await storePhoto(ph, `${slug}/${stamp}-${n + 1}.webp`, 1200, 675, DRY).catch(() => null);
  if (url) inline.push({ url, alt: `${plan.keyword}: ${n === 0 ? "dicas para escolher" : "como economizar"}`, credit: ph.credit });
}
const body = assemble(art, inline);
const words = countWords(body);
log(`"${art.title}" · ${words} palavras · title ${art.seoTitle.length} · description ${art.description.length}`);

// ---------- 5. gravar
const payload = {
  slug,
  title: art.title,
  seoTitle: art.seoTitle,
  description: art.description,
  keyword: plan.keyword,
  keywords: plan.keywords,
  category: plan.category,
  cover: cover ?? undefined,
  coverAlt: art.coverAlt,
  coverCredit: cover ? photos[0]!.credit : undefined,
  coverCreditUrl: cover ? photos[0]!.creditUrl : undefined,
  tags: art.tags,
  relatedCategory: relCat?.path,
  body,
  faq: art.faq,
  status: cfg.publish ? "publicado" : "rascunho",
};
if (DRY) {
  log("dry-run: nada gravado.\n" + JSON.stringify({ ...payload, body: body.slice(0, 1500) + "…", blocks: body.split("\n").filter((l) => l.startsWith("::")) }, null, 2));
  process.exit(0);
}
const saved = await http<{ slug: string; url: string; words: number }>(`${SITE}/api/feed/blog`, { method: "POST", body: JSON.stringify(payload), token: env("FEED_TOKEN") });
log(`${payload.status === "publicado" ? "PUBLICADO" : "RASCUNHO"}: ${SITE}${saved.url} (${saved.words} palavras)`);

// tira o assunto da fila, põe em "Já criados" (com o post) e guarda as fotos usadas (para não repetir)
{
  const fresh = (await studio<{ brand: Brand }>("marca")).brand.blog ?? cfg;
  const used = photos.filter((_, n) => (n === 0 ? !!cover : true)).flatMap(photoKeys);
  await studio("marca", {
    method: "PUT",
    body: JSON.stringify({
      blog: {
        ...fresh,
        topics: queueTopic ? (fresh.topics ?? []).filter((t) => t !== queueTopic) : fresh.topics,
        done: [{ topic: topic || plan.keyword, origin: queueTopic ? "fila" : inputTopic ? "manual" : "ia", at: new Date().toISOString(), slug: saved.slug ?? slug, title: art.title }],
        usedPhotos: used,
      },
    }),
  });
}
