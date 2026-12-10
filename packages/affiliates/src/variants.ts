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
    const key = `${o.networkStoreId}|${gk ? `g:${gk}` : `${pageOf(o.url)}|${norm(o.title)}`}`;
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
