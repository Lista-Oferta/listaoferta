/**
 * Textos por regras (sem IA): usado quando não há chave da OpenAI ou como base/correção do que a IA devolve.
 * As MESMAS regras de tamanho valem para a IA (ver worker/ai/copy.ts).
 */
import { brl, type PostCopy, type SourceProduct } from "./types";
import { finalizeCopy } from "./disclaimers";

export const LIMITS = { headline: 34, subheadline: 52, badge: 12, cta: 20, bullet: 42, bullets: 3, caption: 900, hashtags: 12 } as const;

const cut = (s: string, n: number, keepLines = false) => {
  const t = keepLines ? s.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() : s.replace(/\s+/g, " ").trim();
  if (t.length <= n) return t;
  const c = t.slice(0, n - 1);
  return (c.slice(0, c.lastIndexOf(" ")) || c).replace(/[,;:\-–]$/, "") + "…";
};

/** Nome curto do produto: tira códigos, voltagem e excesso de palavras. */
export function shortTitle(title: string, max: number = LIMITS.subheadline) {
  const t = title
    .replace(/\b[A-Z0-9]{2,}[-/][A-Z0-9-]{2,}\b/g, "") // códigos de modelo
    .replace(/\b(110|127|220|bivolt)\s*v?\b/gi, "")
    .replace(/\s*[-|–]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return cut(t, max);
}

const slugTag = (s: string) =>
  "#" +
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

/** Hashtags da IA completadas com as das regras (a IA às vezes devolve 1 só): 8 a 12, sem repetir, sempre com #listaoferta. */
export function mergeHashtags(ai: unknown, base: string[]) {
  const norm = (h: unknown) => {
    const t = String(h).trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^#a-z0-9_]/g, "");
    return t.replace(/^#*/, "#");
  };
  // aceita lista ou texto ("#a #b #c" num item só)
  const fromAi = (Array.isArray(ai) ? ai : typeof ai === "string" ? [ai] : []).flatMap((h) => String(h).split(/[\s,]+/)).map(norm);
  const all = [...new Set(["#listaoferta", ...fromAi, ...base.map(norm)])].filter((t) => t.length > 2);
  return all.slice(0, LIMITS.hashtags);
}

export function hashtagsFor(p: SourceProduct) {
  const tags = ["#oferta", "#promocao", "#desconto", "#achadinhos", "#listaoferta"];
  if (p.brand) tags.push(slugTag(p.brand));
  const catWord = p.category?.split(/[\s,]+/).find((w) => w.length > 3 && !/^(para|com|sem|das|dos)$/i.test(w));
  if (catWord) tags.push(slugTag(catWord));
  if (p.coupon) tags.push("#cupomdedesconto");
  if (p.freeShipping) tags.push("#fretegratis");
  tags.push(slugTag(p.store.name));
  return [...new Set(tags.filter((t) => t.length > 2))].slice(0, LIMITS.hashtags);
}

const ATTR_LABELS: Record<string, string> = {
  genero: "Gênero",
  voltagem: "Voltagem",
  capacidade: "Capacidade",
  potencia: "Potência",
  armazenamento: "Armazenamento",
  memoria: "Memória",
  tela: "Tela",
  processador: "Processador",
  material: "Material",
  idade: "Idade",
  conectividade: "Conectividade",
  modelo: "Modelo",
  volume: "Volume",
  publico: "Público",
};

export function ruleCopy(p: SourceProduct): PostCopy {
  const d = p.discountPct;
  const headline = d >= 45 ? "Preço despencou" : d >= 30 ? "Oferta imperdível" : d >= 15 ? "Baixou o preço" : "Achado do dia";
  const bullets: string[] = [];
  if (d > 0 && p.listPrice) bullets.push(`Economia de ${brl(p.listPrice - p.price)}`);
  if (p.freeShipping) bullets.push("Frete grátis");
  if (p.installments) bullets.push(cut(p.installments, LIMITS.bullet));
  if (p.storeCount > 1) bullets.push(`Comparado em ${p.storeCount} lojas`);
  for (const [k, v] of Object.entries(p.attrs)) {
    if (bullets.length >= LIMITS.bullets) break;
    if (["marca", "cor", "tamanho"].includes(k)) continue;
    bullets.push(cut(`${ATTR_LABELS[k] ?? k[0]!.toUpperCase() + k.slice(1)}: ${v}`, LIMITS.bullet));
  }
  if (bullets.length < LIMITS.bullets) bullets.push(`Vendido por ${p.store.name}`);

  const name = shortTitle(p.title, 80);
  const coupon = p.coupon?.code ? `Cupom ${p.coupon.code}` : "";
  const lines = [
    `${headline}! ${name}`,
    "",
    p.listPrice && d > 0 ? `De ${brl(p.listPrice)} por ${brl(p.price)} (${d}% off) na ${p.store.name}.` : `Por ${brl(p.price)} na ${p.store.name}.`,
    p.freeShipping ? "Com frete grátis." : "",
    p.coupon ? `Tem cupom da loja: ${p.coupon.code ? `use ${p.coupon.code}` : p.coupon.title}.` : "",
    "",
    "Link na bio para ver a oferta e comparar os preços.",
  ].filter((l, i, a) => l !== "" || (a[i - 1] ?? "") !== "");

  return finalizeCopy({
    headline: cut(headline, LIMITS.headline),
    subheadline: shortTitle(p.title),
    badge: d >= 5 ? `-${d}%` : "OFERTA",
    price: brl(p.price),
    oldPrice: p.listPrice && d >= 5 ? brl(p.listPrice) : "",
    storeLine: cut(`na ${p.store.name}${p.freeShipping ? " · frete grátis" : ""}`, 48),
    cta: "Link na bio",
    bullets: bullets.slice(0, LIMITS.bullets),
    coupon,
    caption: cut(lines.join("\n"), LIMITS.caption, true),
    hashtags: hashtagsFor(p),
  });
}

/** Garante os limites em qualquer texto (IA ou edição manual). */
export function clampCopy(c: Partial<PostCopy>, base: PostCopy): PostCopy {
  const s = (v: unknown, fb: string, n: number) => (typeof v === "string" && v.trim() ? cut(v, n) : fb);
  return finalizeCopy({
    headline: s(c.headline, base.headline, LIMITS.headline),
    subheadline: s(c.subheadline, base.subheadline, LIMITS.subheadline),
    badge: s(c.badge, base.badge, LIMITS.badge),
    price: base.price, // preço sempre vem do produto (a IA não inventa preço)
    oldPrice: base.oldPrice,
    storeLine: s(c.storeLine, base.storeLine, 48),
    cta: s(c.cta, base.cta, LIMITS.cta),
    bullets: Array.isArray(c.bullets) && c.bullets.length ? c.bullets.slice(0, LIMITS.bullets).map((b) => cut(String(b), LIMITS.bullet)) : base.bullets,
    coupon: base.coupon,
    caption: typeof c.caption === "string" && c.caption.trim() ? cut(c.caption, LIMITS.caption, true) : base.caption,
    hashtags: mergeHashtags(c.hashtags, base.hashtags),
  });
}
