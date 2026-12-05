/**
 * Textos dos tipos de post além da oferta simples: comparar lojas, comparar modelos e cupons da semana.
 * Base por regras (sempre funciona); a IA reescreve chamada, legenda e hashtags e, no "comparar modelos",
 * as diferenças e o "ideal para" de cada modelo. Preços e cupons vêm SEMPRE dos dados (a IA não inventa).
 */
import { generateText, Output } from "ai";
import { z } from "zod";
import { clampCopy, hashtagsFor, LIMITS, shortTitle } from "../../shared/copy-rules";
import { finalizeCopy } from "../../shared/disclaimers";
import { brl, type Brand, type PostCopy, type PostCoupon, type PostExtra, type PostKind, type PostModel, type SourceProduct } from "../../shared/types";
import type { Env } from "../env";
import { textModels } from "./providers";

const cut = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const tag = (s: string) => "#" + s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

const ATTR_LABELS: Record<string, string> = { capacidade: "Capacidade", potencia: "Potência", armazenamento: "Armazenamento", memoria: "Memória", tela: "Tela", processador: "Processador", conectividade: "Conexão", voltagem: "Voltagem", volume: "Volume" };

/** Modelo do "comparar modelos" pelas regras (destaques pelos atributos e preço). */
export function ruleModel(p: SourceProduct, role: "barato" | "meio" | "completo"): PostModel {
  const highlights: string[] = [];
  for (const [k, v] of Object.entries(p.attrs ?? {})) {
    if (highlights.length >= 2) break;
    if (ATTR_LABELS[k]) highlights.push(cut(`${ATTR_LABELS[k]}: ${v}`, LIMITS.bullet));
  }
  if (p.discountPct >= 5) highlights.push(`${p.discountPct}% de desconto`);
  if (p.freeShipping && highlights.length < 3) highlights.push("Frete grátis");
  if (highlights.length < 3) highlights.push(`Na ${p.store.name}`);
  return {
    slug: p.slug,
    title: p.title,
    name: shortTitle(p.title, 40),
    brand: p.brand,
    image: p.image,
    price: p.price,
    store: p.store.name,
    highlights: highlights.slice(0, 3),
    idealFor: role === "barato" ? "Quem quer gastar menos" : role === "completo" ? "Quem quer o mais completo" : "Equilíbrio entre preço e recursos",
  };
}

/** Textos por regras para cada tipo. */
export function ruleKindCopy(kind: PostKind, p: SourceProduct, extra: PostExtra): PostCopy {
  if (kind === "comparar-lojas") {
    const offers = p.offers ?? [];
    const top = offers.at(-1)?.price ?? p.price;
    const save = Math.max(0, top - p.price);
    const lines = offers.map((o) => `${o.store.name}: ${brl(o.price)}`);
    return finalizeCopy({
      headline: "Onde está mais barato?",
      subheadline: shortTitle(p.title),
      badge: save >= 1 ? `-${brl(save).replace(/,\d+$/, "")}` : "COMPARE",
      price: brl(p.price),
      oldPrice: "",
      storeLine: cut(`na ${p.store.name} · ${offers.length} lojas comparadas`, 48),
      cta: "Link na bio",
      bullets: lines.slice(0, LIMITS.bullets).map((l) => cut(l, LIMITS.bullet)),
      coupon: "",
      caption: cut(
        [`Comparamos ${shortTitle(p.title, 80)} em ${offers.length} lojas:`, "", ...lines.map((l) => `• ${l}`), "", save >= 1 ? `Na ${p.store.name} você economiza ${brl(save)} em relação à loja mais cara.` : "", "Link na bio para ver a oferta e comparar os preços."].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n"),
        LIMITS.caption,
      ),
      hashtags: [...new Set([...hashtagsFor(p), "#comparacaodeprecos", ...offers.map((o) => tag(o.store.name))])].slice(0, LIMITS.hashtags),
    });
  }
  if (kind === "comparar-modelos") {
    const models = extra.models ?? [];
    const what = p.category ? p.category.toLowerCase() : "modelos";
    return finalizeCopy({
      headline: "Qual escolher?",
      subheadline: cut(`${models.length} opções de ${what} lado a lado`, LIMITS.subheadline),
      badge: "COMPARE",
      price: brl(Math.min(...models.map((m) => m.price))),
      oldPrice: "",
      storeLine: "a partir de",
      cta: "Link na bio",
      bullets: models.slice(0, LIMITS.bullets).map((m) => cut(`${m.name}: ${brl(m.price)}`, LIMITS.bullet)),
      coupon: "",
      caption: cut(
        [`Qual ${what} escolher? Colocamos ${models.length} modelos lado a lado:`, "", ...models.map((m) => `• ${m.name}: ${brl(m.price)} na ${m.store}. Ideal para: ${m.idealFor.toLowerCase()}.`), "", "Link na bio para comparar os preços de cada um."].join("\n"),
        LIMITS.caption,
      ),
      hashtags: [...new Set([...hashtagsFor(p), "#comparativo", "#qualcomprar"])].slice(0, LIMITS.hashtags),
    });
  }
  // cupons da semana
  const coupons = extra.coupons ?? [];
  // o código NUNCA vai no post: quem quiser o cupom pega no site, pelo link de afiliado (senão não há comissão)
  const line = (c: PostCoupon) => `${c.store.name}: ${c.discount ?? (c.code ? "cupom de desconto" : "oferta especial")}`;
  return finalizeCopy({
    headline: "Cupons da semana",
    subheadline: "Desconto extra nas lojas esta semana",
    badge: "CUPONS",
    price: "",
    oldPrice: "",
    storeLine: "",
    cta: "Códigos no link da bio",
    bullets: coupons.slice(0, LIMITS.bullets).map((c) => cut(line(c), LIMITS.bullet)),
    coupon: "",
    caption: cut(["Cupons de desconto ativos esta semana:", "", ...coupons.map((c) => `🏷️ ${line(c)}${c.title ? ` · ${hideCodes(c.title, coupons)}` : ""}`), "", "Os códigos estão no link da bio: toque em “Revelar código” e vá para a loja pelo botão do site para o desconto valer."].join("\n"), LIMITS.caption),
    hashtags: ["#cupom", "#cupomdedesconto", "#cupons", "#desconto", "#promocao", "#listaoferta", ...coupons.map((c) => tag(c.store.name))].slice(0, LIMITS.hashtags),
  });
}

/** Tira qualquer código de cupom do texto (a IA ou o título do cupom podem trazer): o código só aparece no site. */
function hideCodes(text: string, coupons: PostCoupon[]): string {
  let out = text;
  for (const c of coupons) {
    const code = (c.code ?? "").trim();
    if (code.length < 3) continue;
    out = out.split(code).join("(código no link)");
    // também sem diferença de maiúsculas (ex.: "lista10" para LISTA10)
    const plain = code.replace(/[^A-Za-z0-9]/g, "");
    if (plain.length >= 3) out = out.replace(new RegExp(`\\b${plain}\\b`, "gi"), "(código no link)");
  }
  return out;
}

const SYSTEM = `Você escreve posts para o Instagram de um comparador de preços brasileiro.
Regras fixas:
- Português do Brasil com acentuação correta (é, ã, ç; só as hashtags vão sem acento), tom animado mas honesto, sem exageros e sem inventar dados. Nunca use termos de Portugal.
- Use SOMENTE os dados fornecidos. Nunca invente preço, desconto, código de cupom, prazo ou característica.
- headline: até ${LIMITS.headline} caracteres, sem emoji. subheadline: até ${LIMITS.subheadline}. badge: até ${LIMITS.badge}. cta: até ${LIMITS.cta} (ex.: "Link na bio").
- caption: 300 a 800 caracteres, cite os dados principais (lojas e preços, ou modelos e preços, ou cupons), termine com "Link na bio". NÃO escreva avisos legais (o sistema acrescenta sozinho). Até 3 emojis.
- hashtags: 8 a 12, minúsculas, sem acento, começando com #, incluindo #listaoferta.`;

const BASE = z.object({ headline: z.string(), subheadline: z.string(), badge: z.string(), cta: z.string(), caption: z.string(), hashtags: z.array(z.string()) });
const MODELS = BASE.extend({
  models: z.array(z.object({ highlights: z.array(z.string()).describe(`3 diferenças/destaques de até ${LIMITS.bullet} caracteres`), idealFor: z.string().describe("para quem é este modelo, até 40 caracteres, começando com 'Quem'") })).describe("na MESMA ordem dos modelos recebidos"),
});

const TASK: Record<Exclude<PostKind, "oferta">, string> = {
  "comparar-lojas": "Post COMPARANDO O PREÇO do mesmo produto em várias lojas. A chamada destaca onde está mais barato e quanto se economiza.",
  "comparar-modelos": "Post COMPARANDO MODELOS parecidos (lado a lado). Para cada modelo, escreva 3 diferenças úteis (com base nos dados) e para quem ele é ideal; a chamada ajuda a escolher.",
  cupons: "Post semanal com os CUPONS DE DESCONTO ativos de várias lojas. A legenda lista cada loja com o desconto, exatamente como nos dados. NUNCA escreva códigos de cupom (você não os recebe): diga que os códigos estão no link da bio e que é preciso ir para a loja pelo botão do site para o desconto valer.",
};

export async function generateKindCopy(env: Env, brand: Brand, kind: Exclude<PostKind, "oferta">, p: SourceProduct, extra: PostExtra) {
  const base = ruleKindCopy(kind, p, extra);
  const queue = textModels(env);
  if (!queue.length || brand.ai?.copy === "regras") return { copy: base, extra, by: "regras" as const };
  const facts =
    kind === "comparar-lojas"
      ? { produto: p.title, marca: p.brand, lojas: (p.offers ?? []).map((o) => ({ loja: o.store.name, preco: brl(o.price) })), mais_barata: p.store.name }
      : kind === "comparar-modelos"
        ? { categoria: p.category, modelos: (extra.models ?? []).map((m) => ({ nome: m.title, marca: m.brand, preco: brl(m.price), loja: m.store, atributos: m.slug === p.slug ? p.attrs : undefined })) }
        : // sem o código: ele não pode aparecer no post (só no site, pelo link de afiliado)
          { cupons: (extra.coupons ?? []).map((c) => ({ loja: c.store.name, tem_codigo: !!c.code, desconto: c.discount, regra: hideCodes(c.title, extra.coupons ?? []) })) };
  const errors: string[] = [];
  for (const m of queue) {
    try {
      const { output } = await generateText({
        model: m.get(),
        system: SYSTEM,
        prompt: `${TASK[kind]}\nDados (JSON):\n${JSON.stringify(facts)}`,
        output: Output.object({ schema: kind === "comparar-modelos" ? MODELS : BASE }),
        temperature: 0.8,
        maxRetries: 0,
        timeout: 25_000,
        ...(m.providerOptions ? { providerOptions: m.providerOptions as never } : {}),
      });
      if (!output) throw new Error("resposta vazia");
      const o = output as z.infer<typeof MODELS>;
      // bullets e preços continuam os das regras (dados reais); a IA muda chamada, legenda e hashtags
      let copy = clampCopy({ ...o, bullets: base.bullets, storeLine: base.storeLine }, base);
      // cupons: garantia extra de que nenhum código escapou para o texto
      if (kind === "cupons") {
        const cs = extra.coupons ?? [];
        copy = { ...copy, headline: hideCodes(copy.headline, cs), subheadline: hideCodes(copy.subheadline, cs), caption: hideCodes(copy.caption, cs), cta: hideCodes(copy.cta, cs) };
      }
      let next = extra;
      if (kind === "comparar-modelos" && Array.isArray(o.models)) {
        next = {
          ...extra,
          models: (extra.models ?? []).map((md, i) => {
            const ai = o.models[i];
            const hl = (ai?.highlights ?? []).map((h) => cut(String(h), LIMITS.bullet)).filter(Boolean).slice(0, 3);
            return { ...md, highlights: hl.length === 3 ? hl : md.highlights, idealFor: ai?.idealFor ? cut(String(ai.idealFor), 40) : md.idealFor };
          }),
        };
      }
      return { copy, extra: next, by: "ia" as const, model: `${m.provider}/${m.model}` };
    } catch (e) {
      errors.push(`${m.provider}/${m.model}: ${String(e instanceof Error ? e.message : e).slice(0, 120)}`);
    }
  }
  return { copy: base, extra, by: "regras" as const, error: errors.join(" | ") };
}
