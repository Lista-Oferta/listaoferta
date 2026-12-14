/**
 * Conteúdo da página de produto da seleção de SEO (docs/seo-produtos.md), sem consulta extra ao banco:
 *   - mergeSpecs: ficha técnica completa = ficha da loja (product_content.specs) + atributos + marca/códigos
 *   - productAbout: "Sobre o produto" = texto próprio (product_content.body) ou frases montadas dos fatos,
 *     sempre com um parágrafo de preço com variáveis (muda sozinho com as ofertas)
 *   - productFaq: perguntas com respostas de variáveis (preço, lojas, histórico, parcelas) + as do texto próprio
 */
import { formatPrice } from "./format";
import { STOCK_NOTICE } from "./disclaimers";

export type Spec = { n: string; v: string };
type Content = { body: string | null; highlights: string[] | null; faq: { q: string; a: string }[] | null } | null;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
/** Rótulos que significam a mesma coisa (a ficha da loja e os atributos usam nomes diferentes). */
const SAME: Record<string, string> = { voltagemv: "voltagem", tensao: "voltagem", cores: "cor", genero: "genero", numerodepaginas: "paginas", memoriaram: "memoriaram", memoria: "memoriaram" };
const key = (s: string) => SAME[norm(s)] ?? norm(s);

export function mergeSpecs(
  store: Spec[],
  attrs: { label: string; value: string }[],
  extra: { brand: string | null; mpn: string | null; gtin: string | null },
): Spec[] {
  const out: Spec[] = [];
  const seen = new Set<string>();
  const add = (n: string, v: string | null | undefined) => {
    const k = key(n);
    if (!v || !String(v).trim() || seen.has(k)) return;
    seen.add(k);
    out.push({ n, v: String(v).trim() });
  };
  add("Marca", extra.brand);
  for (const s of store) add(s.n, s.v);
  for (const a of attrs) add(a.label, a.value);
  if (extra.mpn && !out.some((s) => /c[oó]digo|modelo|refer[eê]ncia|part number/i.test(s.n) && s.v === extra.mpn)) add("Código do fabricante", extra.mpn);
  const gtin = extra.gtin?.replace(/\D/g, "");
  if (gtin && gtin.length >= 8) add("Código de barras (EAN)", gtin);
  return out.slice(0, 40);
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);
/** Rótulo dentro de frase: minúsculas (siglas ficam), sem unidade entre parênteses ("Voltagem (V)" → "voltagem"). */
const lc = (s: string) => s.replace(/\s*\([^)]*\)/g, "").split(" ").map((w) => (/^[A-Z0-9]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");
/** Características boas para uma frase (curtas, sem códigos). */
const sayable = (specs: Spec[]) =>
  specs.filter((s) => !/^(marca|c[oó]digo|ean|isbn|sku|garantia)/i.test(s.n) && s.v.length <= 40 && !/^\d{6,}$/.test(s.v));

export function productAbout(p: {
  name: string;
  brand: string | null;
  category: string | null;
  specs: Spec[];
  stores: string[];
  price: number;
  storeCount: number;
  discount: number;
  histLow: number | null;
  histFrom: string | null;
  content: Content;
}): { paragraphs: string[]; highlights: string[] } {
  const paragraphs: string[] = [];
  if (p.content?.body) paragraphs.push(...p.content.body.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean));
  else {
    const intro = `${p.name}${p.brand && !p.name.toLowerCase().includes(p.brand.toLowerCase()) ? `, da marca ${p.brand},` : ""}${p.category ? ` está na categoria ${p.category}` : " está no nosso comparador"}.`;
    const facts = sayable(p.specs).slice(0, 5).map((s) => `${lc(s.n)}: ${s.v}`);
    paragraphs.push(facts.length ? `${intro} Principais características: ${list(facts)}.` : intro);
  }
  // preço: sempre com as variáveis do momento
  const where = p.storeCount > 1 ? `entre ${p.storeCount} lojas (${list(p.stores.slice(0, 4))})` : `na ${p.stores[0] ?? "loja"}`;
  let price = `Hoje o menor preço é ${formatPrice(p.price)} ${where}${p.discount >= 5 ? `, com ${p.discount}% de desconto sobre o preço "de"` : ""}.`;
  if (p.histLow && p.histFrom) price += p.price <= p.histLow ? ` É o menor valor que registramos desde ${p.histFrom}.` : ` Desde ${p.histFrom}, o menor valor registrado foi ${formatPrice(p.histLow)}.`;
  price += ` A compra é feita direto no site da loja. ${STOCK_NOTICE}`;
  paragraphs.push(price);
  // sem destaques escritos: título em lista ("Placa X, 8GB GDDR7, 128bits, DLSS") vira destaques
  const parts = p.name.split(/,\s*/).slice(1).map((t) => t.trim()).filter((t) => t.length >= 2 && t.length <= 60);
  const auto = parts.length >= 2 ? parts : [];
  return { paragraphs, highlights: (p.content?.highlights?.length ? p.content.highlights : auto).filter(Boolean).slice(0, 8) };
}

export function productFaq(p: {
  name: string;
  stores: string[];
  price: number;
  bestStore: string | null;
  storeCount: number;
  histLow: number | null;
  histHigh: number | null;
  histFrom: string | null;
  installments: { count: number; value: number; interest: boolean } | null;
  freeShipping: boolean;
  content: Content;
}): { q: string; a: string }[] {
  // nome em lista ("Robô X, 5 Modos, Bivolt") → só a 1ª parte; longo → corta em palavra
  const first = p.name.split(/,\s/)[0]!;
  const n = first.length > 70 ? first.slice(0, first.lastIndexOf(" ", 70)) : first;
  const faq: { q: string; a: string }[] = [
    {
      q: `Qual o menor preço de ${n}?`,
      a: `O menor preço hoje é ${formatPrice(p.price)}${p.bestStore ? ` na ${p.bestStore}` : ""}${p.storeCount > 1 ? `, comparando ${p.storeCount} lojas` : ""}. ${STOCK_NOTICE}`,
    },
  ];
  if (p.stores.length) faq.push({ q: `Onde comprar ${n}?`, a: `Está à venda em ${list(p.stores.slice(0, 6))}. Você compara as ofertas aqui e finaliza a compra no site da loja, com a garantia dela.` });
  if (p.histLow && p.histHigh && p.histFrom && p.histHigh > p.histLow)
    faq.push({
      q: "O preço está bom agora?",
      a: p.price <= p.histLow
        ? `Sim: ${formatPrice(p.price)} é o menor preço que registramos desde ${p.histFrom} (o maior foi ${formatPrice(p.histHigh)}).`
        : `Desde ${p.histFrom}, o preço variou entre ${formatPrice(p.histLow)} e ${formatPrice(p.histHigh)}. Crie um alerta para saber quando baixar.`,
    });
  if (p.installments?.count && p.installments.count > 1)
    faq.push({ q: "Dá para parcelar?", a: `Sim, em até ${p.installments.count}x de ${formatPrice(p.installments.value)}${p.installments.interest ? "" : " sem juros"}${p.bestStore ? ` na ${p.bestStore}` : ""}${p.freeShipping ? ", com frete grátis" : ""}.` });
  // perguntas do texto próprio (sobre o produto) vêm depois das de preço
  for (const f of p.content?.faq ?? []) if (f?.q && f?.a && !faq.some((x) => x.q === f.q)) faq.push(f);
  return faq.slice(0, 7);
}
