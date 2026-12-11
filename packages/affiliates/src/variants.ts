import type { NormalizedOffer } from "./index";

/** Abaixo disso não importamos (item barato demais para valer o espaço no banco). */
export const MIN_PRICE = 20;

const MAX_VALUES = 40;

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Marca própria da loja (adidas na adidas, Funko na FUNKO, Natura Ekos na Natura...). */
export function ownBrand(brand: string | null | undefined, storeName: string, extra: string[] = []) {
  const b = norm(brand ?? "");
  if (!b) return false;
  return [storeName, ...extra].some((n) => {
    const s = norm(n);
    return !!s && (b === s || (s.length >= 4 && b.startsWith(s)));
  });
}

const COLOR_WORDS =
  "preto|preta|branco|branca|azul|marinho|vermelho|vermelha|verde|amarelo|amarela|rosa|roxo|roxa|cinza|laranja|bege|marrom|dourado|dourada|prata|grafite|lilas|lilás|vinho|nude|off white|creme|caqui|coral|turquesa|chumbo|mostarda|petroleo|petróleo|jeans|multicolor|colorido|colorida|claro|clara|escuro|escura|mescla";
/** "Bermuda X - Preto - tam: G": tamanho no fim do título (feeds como o da ASICS mandam 1 linha por tamanho). */
const SIZE_SUFFIX = /\s*[-–|]\s*tam(?:anho)?\.?\s*:?\s*([a-z0-9,./]{1,6})\s*$/i;
/** "... - Preto" / "... - Azul/Branco": cor no fim do título (1 página por cor). */
const COLOR_SUFFIX = new RegExp(`\\s*[-–]\\s*((?:${COLOR_WORDS})(?:\\s*[/ e]+\\s*(?:${COLOR_WORDS}))*)\\s*$`, "i");
/** Sem traço: "Banqueta Charles Eames Azul" (Mobly), "Tênis Olympikus Nuvem 34 Azul" (Olympikus: numeração + cor). */
const COLOR_END = new RegExp(`\\s((?:${COLOR_WORDS})(?:\\s*/\\s*(?:${COLOR_WORDS}))*)\\s*$`, "i");
/** Numeração no fim só em calçado (em TV, "50" é o tamanho da tela e é outro modelo). */
const SHOE = /^(tenis|sapatenis|sapato|sandalia|chinelo|bota|chuteira|sapatilha|mocassim|scarpin|tamanco|papete|rasteira|slide)\b/;
const SHOE_SIZE_END = /\s(?:(1[5-9]|[2-4]\d)(?:[.,]5)?|(1[5-9]|[2-4]\d)\s?[-/]\s?(1[5-9]|[2-4]\d))\s*$/;
/** Tamanho em letra no fim só em roupa ("Legging X Feminina G"; em "Moto G" o G é o nome). */
const APPAREL = /^(legging|calca|bermuda|short|shorts|saia|vestido|blusa|blusao|camiseta|camisa|regata|top|cropped|jaqueta|casaco|corta vento|moletom|agasalho|colete|macacao|body|sutia|cueca|calcinha|meia|meias|pijama|conjunto|polo|bata|kimono|jardineira|maio|biquini|sunga|bone)\b/;
const LETTER_SIZE_END = /\s(PP|P|M|G|GG|XG|XGG|EG|EGG|EXG|[1-5]G|XS|S|L|XL|XXL)\s*$/;
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s: string) => s.trim().split(/\s+/).length;
const niceColor = (c: string) => c.toLowerCase().replace(/(^|[\s/])(?!e\s)([a-zà-ú])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());

/** Separa o modelo do tamanho e da cor que vêm no fim do título. */
export function splitVariantTitle(title: string): { base: string; size?: string; color?: string } {
  let base = title;
  let size: string | undefined;
  let color: string | undefined;
  const sm = base.match(SIZE_SUFFIX);
  if (sm && sm.index! > 3) {
    size = sm[1]!.toUpperCase();
    base = base.slice(0, sm.index).replace(/\s*[-–,]\s*$/, "");
  }
  // numeração de calçado no fim ("Tênis X 34 Azul", "Chuteira X - Azul - 32"): tira antes ou depois da cor
  const shoeSize = () => {
    if (size) return;
    const p = plain(base);
    const ss = SHOE.test(p) ? base.match(SHOE_SIZE_END) : APPAREL.test(p) ? base.match(LETTER_SIZE_END) : null;
    if (ss && words(base.slice(0, ss.index)) >= 3) {
      size = ss[0].trim().replace(",", ".");
      base = base.slice(0, ss.index).replace(/\s*[-–,]\s*$/, "");
    }
  };
  shoeSize();
  const cm = base.match(COLOR_SUFFIX);
  if (cm && cm.index! > 3) {
    color = niceColor(cm[1]!);
    base = base.slice(0, cm.index);
  } else {
    // sem traço: só com nome de modelo de 3+ palavras antes da cor (evita juntar coisas diferentes)
    const ce = base.match(COLOR_END);
    if (ce && words(base.slice(0, ce.index)) >= 3) {
      color = niceColor(ce[1]!);
      base = base.slice(0, ce.index);
    }
  }
  shoeSize();
  return { base: base.trim(), size, color };
}

/** Página do produto sem parâmetros de variação (?cor=, ?sku=, #...). */
const pageOf = (url: string) => (url.split(/[?#]/)[0] ?? url).toLowerCase();

interface Group {
  best?: NormalizedOffer; // a mais barata em estoque
  minId: string; // id estável do modelo: o menor externalId em estoque (ou de todos, se esgotado)
  anyId: string;
  store: string;
  values: Map<string, Set<string>>;
}

/**
 * Junta as variações (cor, tamanho...) de um mesmo modelo numa oferta só:
 * fica a mais barata em estoque, com as listas de variações em `variants`.
 * Modelo = groupKey do feed, ou a mesma página (link sem parâmetros) com o mesmo título.
 */
export class VariantCollector {
  private groups = new Map<string, Group>();

  add(o: NormalizedOffer) {
    // groupKey de verdade: feeds como o da Giuliana Flores mandam "N"/"Y" nessa coluna (viraria 1 produto só)
    const gk = o.groupKey && o.groupKey.length >= 3 && !/^(yes|no|true|false|null|none)$/i.test(o.groupKey) ? o.groupKey : null;
    // tamanho/cor no fim do título: o modelo é o título sem eles (cada cor tem página própria, então não usa a página)
    const split = gk ? null : splitVariantTitle(o.title);
    const byTitle = !!split && !!(split.size || split.color);
    if (byTitle) {
      const v: Record<string, string[]> = { ...(o.variants ?? {}) };
      if (split!.size) v.tamanho = [...(v.tamanho ?? []), split!.size];
      if (split!.color) v.cor = [...(v.cor ?? []), split!.color];
      o = { ...o, title: split!.base, variants: v };
    }
    const key = `${o.networkStoreId}|${gk ? `g:${gk}` : byTitle ? `t:${norm(o.title)}` : `${pageOf(o.url)}|${norm(o.title)}`}`;
    let g = this.groups.get(key);
    if (!g) {
      g = { minId: "", anyId: o.externalId, store: o.networkStoreId, values: new Map() };
      this.groups.set(key, g);
    }
    if (o.externalId < g.anyId) g.anyId = o.externalId;
    if (!o.inStock) return;
    if (!g.minId || o.externalId < g.minId) g.minId = o.externalId;
    if (!g.best || o.price < g.best.price) g.best = o;
    for (const [k, list] of Object.entries(o.variants ?? {})) {
      const set = g.values.get(k) ?? new Set<string>();
      for (const v of list) if (v && set.size < MAX_VALUES) set.add(v.trim().slice(0, 40));
      g.values.set(k, set);
    }
  }

  get size() {
    return this.groups.size;
  }

  /** Uma oferta por modelo. Modelos sem nada em estoque saem com inStock=false (para apagar a que já existe). */
  offers(): NormalizedOffer[] {
    const out: NormalizedOffer[] = [];
    for (const g of this.groups.values()) {
      if (!g.best) {
        out.push({ networkStoreId: g.store, externalId: g.anyId, inStock: false } as NormalizedOffer);
        continue;
      }
      const variants: Record<string, string[]> = {};
      for (const [k, set] of g.values) if (set.size > 1) variants[k] = [...set].sort(sizeOrder);
      out.push({ ...g.best, externalId: g.minId, variants: Object.keys(variants).length ? variants : undefined });
    }
    return out;
  }
}

const LETTERS = ["PP", "P", "M", "G", "GG", "XG", "XGG", "EG", "EGG"];
/** Ordena tamanhos: números em ordem numérica, PP < P < M < G..., o resto em ordem alfabética. */
function sizeOrder(a: string, b: string) {
  const na = Number(a.replace(",", ".")), nb = Number(b.replace(",", "."));
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  const la = LETTERS.indexOf(a.toUpperCase()), lb = LETTERS.indexOf(b.toUpperCase());
  if (la >= 0 && lb >= 0) return la - lb;
  return a.localeCompare(b, "pt-BR");
}
