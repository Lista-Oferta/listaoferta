/**
 * Curadoria diária da home com IA (GitHub Actions "home-curate.yml", às 5h20 de Brasília; o cron do Studio dispara na hora).
 *
 * 1. A IA lista o que está em alta no Brasil agora (lançamentos de séries, filmes, games e livros, datas como o Natal).
 * 2. Buscamos produtos REAIS do site (search_products) nesses temas e nas categorias "desejo": perfumes, notebooks,
 *    gamer, tênis, celulares, fones sem fio, air fryer, vestidos e casacos, TVs, secadores e pequenos eletros, livros.
 *    SÓ das lojas foco (packages/db/taxonomy/lojas-foco.json), com buscas próprias da Samsung (prioridade total).
 * 3. A IA escolhe os mais interessantes ("dá vontade de comprar"), com marcas boas (Lenovo, Samsung, adidas...),
 *    3 por persona para os "Destaques do dia" e uma lista por vaga do topo (1: achado até R$ 400, 2: caro, 3: médio);
 *    o topo sorteia entre os 3 primeiros de cada lista a cada atualização (refresh_home_hero, 2 h).
 *    Também ordena os melhores Samsung (kind "samsung"): refresh_home_ai garante 1 Samsung nos "Destaques do dia".
 * 3b. Uma segunda chamada à IA valida cada escolhido: é produto de grande desejo E bastante vendido no Brasil?
 *    O reprovado sai e entra o próximo da lista (reserva).
 * 4. Grava só os ids em public.home_ai_picks e atualiza o cache (refresh_home_ai / refresh_home_hero).
 *
 * Uso: pnpm exec tsx scripts/home-curate.ts [--dry-run]
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generateText, Output } from "ai";
import { z } from "zod";
import { textModels, type ModelChoice } from "../worker/ai/providers";
import type { Env } from "../worker/env";

const vars: Record<string, string> = {};
if (existsSync(".dev.vars")) for (const l of readFileSync(".dev.vars", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0) vars[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, ""); }
const env = (k: string) => (process.env[k] ?? vars[k] ?? "").replace(/[^\x21-\x7E]/g, "");
const DRY = process.argv.includes("--dry-run");
const SUPA = (env("SUPABASE_URL") || "https://bcavddmyxkodslzhlnzl.supabase.co").replace(/\/$/, "");
const KEY = env("SUPABASE_SERVICE_ROLE_KEY");
if (!KEY) throw new Error("falta SUPABASE_SERVICE_ROLE_KEY");
const log = (...a: unknown[]) => console.log("[curadoria]", ...a);
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${SUPA}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${t.slice(0, 200)}`);
  return (t ? JSON.parse(t) : null) as T;
}

// ---------- IA (mesma fila do Studio: Gemini → Groq → OpenRouter → OpenAI)
const aiEnv = Object.fromEntries(["AI_PROVIDERS", "GEMINI_API_KEY", "GEMINI_MODEL", "GROQ_API_KEY", "GROQ_MODEL", "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "OPENAI_API_KEY", "OPENAI_MODEL"].map((k) => [k, env(k) || undefined])) as unknown as Env;
const MODELS: ModelChoice[] = textModels(aiEnv);
if (!MODELS.length) throw new Error("nenhuma IA configurada (GEMINI_API_KEY, GROQ_API_KEY…)");

async function ai<T>(schema: z.ZodType<T>, system: string, prompt: string, temperature = 0.5): Promise<T> {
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
        maxOutputTokens: 8_000,
        timeout: 180_000,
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

// ---------- regras
/** Lojas foco (lista única do projeto) → nomes como em products.store_names. Destaques e topo só com elas. */
const FOCUS_FILE = fileURLToPath(new URL("../../../packages/db/taxonomy/lojas-foco.json", import.meta.url));
const focusSlugs = (JSON.parse(readFileSync(FOCUS_FILE, "utf8")) as { lojas: { slug: string }[] }).lojas.map((l) => l.slug);
const focusStores = (await rest<{ name: string }[]>(`stores?select=name&slug=in.(${focusSlugs.join(",")})`)).map((r) => r.name);
const samsungStores = (await rest<{ name: string }[]>("stores?select=name&slug=eq.samsung")).map((r) => r.name);
if (!focusStores.length) throw new Error("nenhuma loja foco encontrada no banco");
log(`lojas foco: ${focusStores.join(", ")}`);
/** Categorias "desejo" (pedido do dono do site) → busca no catálogo. */
const GROUPS: { name: string; q: string; min?: number; max?: number }[] = [
  { name: "perfume", q: "perfume", min: 60 },
  { name: "notebook", q: "notebook", min: 1500 },
  { name: "gamer", q: "console", min: 300 },
  { name: "gamer", q: "headset gamer", min: 120 },
  { name: "gamer", q: "jogo ps5", min: 80 },
  { name: "tênis", q: "tenis", min: 200 },
  { name: "celular", q: "smartphone", min: 700 },
  { name: "fone sem fio", q: "fone bluetooth", min: 100 },
  { name: "air fryer", q: "air fryer", min: 250 },
  { name: "moda", q: "vestido", min: 150 },
  { name: "moda", q: "jaqueta", min: 200 },
  { name: "TV", q: "smart tv", min: 1200 },
  { name: "eletroportátil", q: "secador de cabelo", min: 120 },
  { name: "eletroportátil", q: "barbeador", min: 100 },
  { name: "eletroportátil", q: "cafeteira", min: 200 },
  { name: "livros", q: "livro", min: 30 },
];
/** Samsung tem prioridade total: buscas próprias (loja Samsung ou marca Samsung nas outras lojas foco). */
const SAMSUNG_GROUPS: { q: string; min: number }[] = [
  { q: "galaxy s", min: 1500 },
  { q: "galaxy z", min: 2500 },
  { q: "galaxy a", min: 700 },
  { q: "smart tv samsung", min: 1500 },
  { q: "galaxy buds", min: 200 },
  { q: "galaxy watch", min: 500 },
  { q: "galaxy tab", min: 800 },
  { q: "samsung", min: 300 },
];
/** Marcas boas (bônus na pré-seleção e citadas para a IA). */
const GOOD_BRANDS = ["lenovo", "samsung", "apple", "motorola", "xiaomi", "dell", "acer", "asus", "lg", "sony", "jbl", "philips", "walita", "electrolux", "mondial", "britania", "oster", "arno", "taiff", "nespresso", "dyson", "adidas", "nike", "puma", "new balance", "olympikus", "mizuno", "natura", "o boticario", "eudora", "jequiti", "carolina herrera", "paco rabanne", "dior", "lancome", "azzaro", "playstation", "xbox", "nintendo", "logitech", "hyperx", "redragon", "razer", "funko", "lego", "intrinseca", "rocco", "companhia das letras"];
/** Fora da home: comida, remédio, acessórios e peças. */
const BLOCK = /\b(capa|capinha|case|pelicula|cabo|carregador|suporte|refil|adaptador|peca|reposicao|filtro|resistencia|parafuso|kit limpeza|bateria|controle remoto|alimento|racao|suplemento|whey|vitamina|remedio|medicamento|cha|cafe em|capsula|infantil|bebe)\b/;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const PERSONAS = [
  { slot: 1, name: "ela, 30 anos", likes: "cabelo e beleza (secador, chapinha, perfume), tênis de marca, moda, fone sem fio" },
  { slot: 2, name: "gamer, 23 a 40 anos", likes: "jogos, consoles, periféricos gamer, notebook gamer, headset, colecionáveis (Funko)" },
  { slot: 3, name: "ela, 50+ anos", likes: "livros (lançamentos e best-sellers), roupas e vestidos, eletroportáteis (air fryer, cafeteira), perfume" },
  { slot: 4, name: "ele, 30 a 50 anos", likes: "eletro, TV, notebook, celular, ferramentas, carro, tênis de marca, barbeador, perfume" },
];

interface Hit { id: string; slug: string; title: string; brand?: string | null; stores: string[]; category?: string; imageUrl?: string; minPrice: number; discountPct?: number | null; offerCount?: number }

// "galaxy" sozinho pegaria "Guardiões da Galáxia": só as linhas da Samsung
const isSamsung = (h: Hit) => /\bsamsung\b|\bgalaxy (s|z|a|m|tab|watch|buds|book|fit)/.test(norm(`${h.brand ?? ""} ${h.title}`)) || h.stores.some((s) => samsungStores.includes(s));

/** Busca só nas lojas foco (ou nas lojas pedidas). */
async function search(q: string, sort: "desconto" | "relevancia", min?: number, max?: number, size = 14, stores = focusStores): Promise<Hit[]> {
  const r = await rest<{ hits: Hit[] }>("rpc/search_products", { method: "POST", body: JSON.stringify({ p_q: q, p_stores: stores, p_sort: sort, p_page: 1, p_page_size: size, p_min_price: min ?? null, p_max_price: max ?? null }) }).catch((e) => (log("busca falhou", q, (e as Error).message), { hits: [] }));
  return (r.hits ?? []).filter((h) => h.imageUrl && !/noimage/i.test(h.imageUrl) && h.minPrice > 0 && !BLOCK.test(norm(h.title)));
}

// ---------- 1. tendências
const today = new Date(Date.now() - 3 * 3600_000);
const dateBr = today.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
const trends = await ai(
  z.object({ trends: z.array(z.object({ termo: z.string(), motivo: z.string() })).max(10) }),
  "Você é curador de compras de um comparador de preços do Brasil. Responda em português do Brasil.",
  `Hoje é ${dateBr}. Liste até 10 temas de PRODUTO em alta no Brasil nesta época: lançamentos e estreias (séries, filmes, games, livros), datas comemorativas próximas (Natal, Black Friday, Dia das Mães...), febres do momento.
Cada "termo" é uma busca curta de loja (2 a 4 palavras, sem marca de loja), que traga produtos físicos, ex.: "harry potter", "funko star wars", "ps5", "kit presente perfume", "livro mais vendido". Nada de comida, bebida ou remédio.`,
  0.7,
);
log("tendências:", trends.trends.map((t) => t.termo).join(", "));

// ---------- 2. candidatos reais
type Cand = Hit & { group: string };
const cands: Cand[] = [];
const seen = new Set<string>();
const add = (hs: Hit[], group: string, max: number) => {
  let n = 0;
  // marcas boas primeiro, depois maior desconto
  const good = (h: Hit) => GOOD_BRANDS.some((b) => norm(`${h.brand ?? ""} ${h.title}`).includes(b));
  for (const h of [...hs].sort((a, b) => Number(good(b)) - Number(good(a)) || (b.discountPct ?? 0) - (a.discountPct ?? 0))) {
    const k = norm(h.title).slice(0, 32);
    if (seen.has(h.id) || seen.has(k)) continue;
    seen.add(h.id);
    seen.add(k);
    cands.push({ ...h, group });
    if (++n >= max) break;
  }
};
for (const g of GROUPS) add(await search(g.q, "desconto", g.min, g.max), g.name, 5);
for (const g of SAMSUNG_GROUPS) {
  // primeiro a loja oficial Samsung; sem ela (ou sem resultado), a marca Samsung nas outras lojas foco
  const own = samsungStores.length ? await search(g.q, "relevancia", g.min, undefined, 10, samsungStores) : [];
  add((own.length ? own : await search(g.q, "relevancia", g.min, undefined, 10)).filter(isSamsung), "samsung", 3);
}
for (const t of trends.trends) add(await search(t.termo, "relevancia", 40, undefined, 10), `em alta: ${t.termo}`, 4);
log(`${cands.length} candidatos`);
if (cands.length < 20) throw new Error("poucos candidatos; mantendo a curadoria anterior");

// ---------- 3. escolha da IA
const list = cands.map((c, i) => `${i}. ${c.title} | marca: ${c.brand ?? "-"} | R$ ${c.minPrice.toFixed(2)}${c.discountPct ? ` | -${Math.round(c.discountPct)}%` : ""} | ${c.stores.length} loja(s) | grupo: ${c.group}`).join("\n");
const pick = await ai(
  z.object({
    personas: z.array(z.object({ slot: z.number().int(), ids: z.array(z.number().int()).max(6) })),
    hero_barato: z.array(z.number().int()).max(6),
    hero_caro: z.array(z.number().int()).max(6),
    hero_medio: z.array(z.number().int()).max(6),
    samsung: z.array(z.number().int()).max(6),
  }),
  `Você é o curador da página inicial do ListaOferta, comparador de preços do Brasil. Escolha produtos "sexy": desejados, bonitos na foto, de marca boa (${GOOD_BRANDS.slice(0, 20).join(", ")}...), atuais (lançamentos e temas em alta) e com bom preço. Evite itens sem graça, genéricos, acessórios, peças, infantis e repetidos (o mesmo modelo em cores diferentes).`,
  `Produtos disponíveis (use só os números desta lista):
${list}

Temas em alta hoje: ${trends.trends.map((t) => `${t.termo} (${t.motivo})`).join("; ")}.

Devolva:
- personas: para cada persona, até 6 números em ordem de preferência (os 3 primeiros vão para a vitrine, os outros são reserva). Sem repetir produto entre personas. Misture tipos de produto e inclua pelo menos 1 tema em alta quando fizer sentido.
${PERSONAS.map((p) => `  slot ${p.slot} = ${p.name}: ${p.likes}`).join("\n")}
- hero_barato: até 6 números de "achados" de R$ 60 a R$ 400 que dão vontade de comprar na hora (perfume, fone, Funko, livro lançamento, smartwatch...), em ordem de preferência.
- hero_caro: até 6 números de produtos "sonho" de R$ 1.500 ou mais (notebook, TV, celular, console...), em ordem de preferência.
- hero_medio: até 6 números de produtos de R$ 250 a R$ 1.500 que chamam atenção (tênis de marca, fone, air fryer, perfume importado, jogo lançamento...).
- samsung: até 6 números de produtos Samsung (Galaxy, TV, Buds, Watch, Tab...) em ordem de preferência: os mais desejados e vendidos. A Samsung tem prioridade: pode usar o mesmo produto também numa persona.`,
  0.4,
);

// ---------- 3b. validação com IA: grande desejo E bastante vendido (reprovado sai, entra a reserva)
const chosen = [...new Set([...pick.personas.flatMap((p) => p.ids), ...pick.hero_barato, ...pick.hero_caro, ...pick.hero_medio, ...pick.samsung])].filter((i) => cands[i]);
/** Nota mínima (0 a 10) em desejo e em vendas para ficar na vitrine. */
const MIN_SCORE = 6;
const check = await ai(
  z.object({ items: z.array(z.object({ id: z.number().int(), desejo: z.number().min(0).max(10), vendas: z.number().min(0).max(10), motivo: z.string() })) }),
  "Você é especialista em varejo e e-commerce do Brasil. Seja exigente, mas justo, e responda em português do Brasil.",
  `Hoje é ${dateBr}. Estes produtos vão para a vitrine principal de um comparador de preços. TODOS EXISTEM e estão à venda agora em lojas oficiais:
modelos que você não conhece (Galaxy S26, Z Flip8, Buds4, Watch8, novas gerações de JBL, PS5, iPhone...) são LANÇAMENTOS recentes, nunca "fictícios".
Para CADA número, dê duas notas de 0 a 10:
- desejo: o quanto o consumidor brasileiro sonha em ter (marca forte, modelo conhecido ou lançamento, bonito na foto). Genérico, acessório, peça, item sem graça ou de marca desconhecida = nota baixa. Preço alto NÃO reduz o desejo.
- vendas: o quanto o produto (ou a LINHA dele, para lançamentos: Galaxy S/A/Flip, Buds, JBL Flip/Charge/Tune, Air Fryer, PS5...) vende no Brasil. Modelo de nicho, antigo/encalhado ou raro = nota baixa. Preço alto só reduz se o produto for de nicho.
- motivo: até 10 palavras, coerente com as notas.

${chosen.map((i) => `${i}. ${cands[i]!.title} | marca: ${cands[i]!.brand ?? "-"} | R$ ${cands[i]!.minPrice.toFixed(2)} | ${cands[i]!.stores.length} loja(s)`).join("\n")}`,
  0.2,
).catch((e) => (log("validação da IA falhou, seguindo sem ela:", (e as Error).message), null));
const rejected = new Set<number>();
for (const it of check?.items ?? []) {
  if (cands[it.id] && (it.desejo < MIN_SCORE || it.vendas < MIN_SCORE)) {
    rejected.add(it.id);
    log(`reprovado pela IA (desejo ${it.desejo}, vendas ${it.vendas}): ${cands[it.id]!.title.slice(0, 60)} (${it.motivo})`);
  }
}
if (check) log(`validação: ${check.items.length - rejected.size} aprovados, ${rejected.size} reprovados (nota mínima ${MIN_SCORE})`);
const approved = (ids: number[]) => ids.filter((i) => !rejected.has(i));

// ---------- validação (números da lista, faixas de preço, sem repetir)
const used = new Set<number>();
const valid = (ids: number[], ok: (c: Cand) => boolean, max: number) => {
  const out: number[] = [];
  for (const i of ids) if (cands[i] && !used.has(i) && ok(cands[i]!) && out.length < max) (out.push(i), used.add(i));
  return out;
};
// validação de desejo/vendas: só tira o reprovado se sobrar o bastante para a vitrine (senão vale a escolha original)
const personaIds = (slot: number) => pick.personas.find((x) => x.slot === slot)?.ids ?? [];
const enough = PERSONAS.reduce((n, p) => n + Math.min(3, approved(personaIds(p.slot)).length), 0) >= 8;
if (!enough && rejected.size) log("validação reprovou demais: os Destaques do dia ficam com a escolha original");
const ok = (ids: number[]) => (enough ? approved(ids) : ids);
const heroBarato = valid(ok(pick.hero_barato), (c) => c.minPrice >= 60 && c.minPrice <= 400 && !/cebolinha/.test(norm(c.title)), 6);
const heroCaro = valid(ok(pick.hero_caro), (c) => c.minPrice >= 1500, 6);
const heroMedio = valid(ok(pick.hero_medio), (c) => c.minPrice >= 250 && c.minPrice < 1500, 6);
const personas = PERSONAS.map((p) => ({ slot: p.slot, ids: valid(ok(personaIds(p.slot)), () => true, 6) }));
// Samsung (prioridade total): lista da IA (pode repetir produto das personas), completada com os candidatos Samsung;
// refresh_home_ai põe o 1º ativo nos Destaques do dia quando nenhum Samsung estiver lá
const samsungAll = [...new Set([...pick.samsung, ...cands.map((c, i) => (isSamsung(c) ? i : -1))])].filter((i) => cands[i] && isSamsung(cands[i]!));
const samsung = [...samsungAll.filter((i) => !rejected.has(i)), ...samsungAll.filter((i) => rejected.has(i))].slice(0, 6);

const day = today.toISOString().slice(0, 10);
const rows = [
  ...heroBarato.map((i, r) => ({ kind: "hero", slot: 1, rank: r, product_id: cands[i]!.id, reason: cands[i]!.group, day })),
  ...heroCaro.map((i, r) => ({ kind: "hero", slot: 2, rank: r, product_id: cands[i]!.id, reason: cands[i]!.group, day })),
  ...heroMedio.map((i, r) => ({ kind: "hero", slot: 3, rank: r, product_id: cands[i]!.id, reason: cands[i]!.group, day })),
  ...personas.flatMap((p) => p.ids.map((i, r) => ({ kind: "destaques", slot: p.slot, rank: r, product_id: cands[i]!.id, reason: cands[i]!.group, day }))),
  ...samsung.map((i, r) => ({ kind: "samsung", slot: 1, rank: r, product_id: cands[i]!.id, reason: cands[i]!.group, day })),
];
log("topo barato:", heroBarato.map((i) => cands[i]!.title.slice(0, 50)).join(" | "));
log("topo caro:", heroCaro.map((i) => cands[i]!.title.slice(0, 50)).join(" | "));
log("topo médio:", heroMedio.map((i) => cands[i]!.title.slice(0, 50)).join(" | "));
log("samsung:", samsung.map((i) => cands[i]!.title.slice(0, 50)).join(" | ") || "(nenhum produto Samsung nas lojas foco)");
for (const p of personas) log(`persona ${p.slot}:`, p.ids.slice(0, 3).map((i) => cands[i]!.title.slice(0, 45)).join(" | "));
if (personas.reduce((s, p) => s + Math.min(3, p.ids.length), 0) < 8) throw new Error("a IA escolheu poucos produtos válidos; mantendo a curadoria anterior");

if (DRY) {
  log("--dry-run: nada gravado");
} else {
  await rest("home_ai_picks?kind=in.(hero,destaques,samsung)", { method: "DELETE" });
  await rest("home_ai_picks", { method: "POST", body: JSON.stringify(rows), headers: { Prefer: "return=minimal" } });
  await rest("rpc/refresh_home_ai", { method: "POST", body: "{}" });
  await rest("rpc/refresh_home_hero", { method: "POST", body: "{}" });
  log(`gravado: ${rows.length} escolhas; topo e "Destaques do dia" atualizados`);
}
