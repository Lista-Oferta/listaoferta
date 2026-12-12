/**
 * Camada de busca do site.
 *
 * Implementação: Postgres (Supabase) via RPC `search_products` / `suggest_products`.
 * Filtros:
 *  - gerais: preço (com faixas sugeridas), desconto mínimo, "só lojas com cupom", loja, categoria;
 *  - por categoria: atributos extraídos do título (packages/db/taxonomy/attributes.mjs → filters.json).
 */
import type { ProductDoc } from "@listaoferta/search";
import filtersData from "@listaoferta/db/taxonomy/filters.json";
import { publicDb, serviceDb } from "./db";

export const PAGE_SIZE = 24;

/** Facetas gerais multi-seleção (OR dentro do grupo, AND entre grupos). */
export const FACETS = {
  stores: "Loja",
  category: "Categoria",
} as const;
export type FacetKey = keyof typeof FACETS;

/** Nome do parâmetro de URL para cada faceta geral. */
export const FACET_PARAM: Record<FacetKey, string> = {
  stores: "loja",
  category: "categoria",
};

export const SORTS = {
  relevancia: { label: "Mais relevantes" },
  "menor-preco": { label: "Menor preço" },
  "maior-preco": { label: "Maior preço" },
  desconto: { label: "Maior desconto" },
  recentes: { label: "Mais recentes" },
} as const;
export type SortKey = keyof typeof SORTS;

export const DISCOUNT_STEPS = [10, 20, 30, 50] as const;

// ---------- Filtros por categoria ----------
export interface AttrFilter {
  key: string;
  label: string;
  /** "options": ordem definida (tamanhos, GB...); "count": mais frequentes primeiro (marca, cor...) */
  sort: "count" | "options";
  values: string[];
}
const FILTERS = filtersData as unknown as { keys: string[]; filters: Record<string, AttrFilter[]> };
/** Todas as chaves de atributo (também são os nomes dos parâmetros de URL). */
export const ATTR_KEYS: string[] = FILTERS.keys;
/** Filtros de uma categoria, na ordem de exibição (os 3 primeiros são os principais). */
export function categoryFilters(slug?: string | null): AttrFilter[] {
  return (slug && FILTERS.filters[slug]) || [];
}
/** Rótulo de um atributo (para chips de filtros ativos). */
export function attrLabel(key: string, slug?: string | null): string {
  return (
    categoryFilters(slug).find((f) => f.key === key)?.label ??
    Object.values(FILTERS.filters).flat().find((f) => f.key === key)?.label ??
    key
  );
}

// ---------- Tipos ----------
export interface SearchParams {
  q: string;
  page: number;
  sort: SortKey;
  facets: Record<FacetKey, string[]>;
  attrs: Record<string, string[]>;
  minPrice?: number;
  maxPrice?: number;
  minDiscount?: number;
  withCoupon: boolean;
}

export interface PriceStats {
  min: number;
  max: number;
  p25: number;
  p50: number;
  p75: number;
}

export interface SearchResult {
  hits: ProductDoc[];
  totalHits: number;
  totalPages: number;
  facetDistribution: Record<FacetKey, Record<string, number>>;
  attrDistribution: Record<string, Record<string, number>>;
  discount: Record<string, number>;
  couponCount: number;
  price: PriceStats | null;
  processingTimeMs: number;
  /** Termo corrigido quando a busca original não encontrou nada (erro de digitação). */
  corrected?: string;
}

export function parseSearchParams(url: URL): SearchParams {
  const sp = url.searchParams;
  const sort = (sp.get("ordem") ?? "relevancia") as SortKey;
  const num = (v: string | null) => (v && !Number.isNaN(Number(v)) && Number(v) >= 0 ? Number(v) : undefined);
  const attrs: Record<string, string[]> = {};
  for (const k of ATTR_KEYS) {
    const v = sp.getAll(k).filter(Boolean).slice(0, 20);
    if (v.length) attrs[k] = v;
  }
  const disc = num(sp.get("desconto_min"));
  return {
    q: (sp.get("q") ?? "").trim().slice(0, 200),
    page: Math.max(1, Math.min(200, Number(sp.get("pagina")) || 1)),
    sort: sort in SORTS ? sort : "relevancia",
    facets: {
      stores: sp.getAll("loja"),
      category: sp.getAll("categoria"),
    },
    attrs,
    minPrice: num(sp.get("preco_min")),
    maxPrice: num(sp.get("preco_max")),
    minDiscount: disc && disc > 0 && disc <= 90 ? disc : undefined,
    withCoupon: sp.get("com_cupom") === "1",
  };
}

/**
 * Faixa de preço escrita na busca ("presentes até 50 reais", "fone abaixo de R$ 200", "tv acima de 3000"):
 * devolve o termo sem ela e os limites, para a página redirecionar com preco_min/preco_max (filtro removível).
 */
export function priceIntent(q: string): { q: string; min?: number; max?: number } | null {
  const num = (v: string) => Number(v.replace(/\./g, "").replace(",", "."));
  const money = String.raw`(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?\s*(?:reais|real|r\$)?`;
  const rules: { re: RegExp; set: (m: RegExpMatchArray) => { min?: number; max?: number } }[] = [
    { re: new RegExp(String.raw`\b(?:entre|de)\s+${money}\s+(?:e|a|até|ate)\s+${money}`, "i"), set: (m) => ({ min: num(m[1]!), max: num(m[2]!) }) },
    { re: new RegExp(String.raw`\b(?:até|ate|abaixo de|menos de|por até|por ate|no máximo|no maximo)\s+${money}`, "i"), set: (m) => ({ max: num(m[1]!) }) },
    { re: new RegExp(String.raw`\b(?:acima de|mais de|a partir de)\s+${money}`, "i"), set: (m) => ({ min: num(m[1]!) }) },
  ];
  for (const r of rules) {
    const m = q.match(r.re);
    if (!m) continue;
    const lim = r.set(m);
    if (Object.values(lim).some((v) => !(v! > 0) || v! > 1_000_000)) return null;
    const rest = q.replace(m[0], " ").replace(/\s+/g, " ").trim();
    return { q: rest, ...lim };
  }
  return null;
}

/** Há algum filtro além da categoria/ordem? (páginas filtradas ficam fora do índice do Google) */
export function hasActiveFilters(p: SearchParams, ignore?: FacetKey) {
  return (
    Object.entries(p.facets).some(([k, v]) => k !== ignore && v.length > 0) ||
    Object.keys(p.attrs).length > 0 ||
    p.minPrice !== undefined ||
    p.maxPrice !== undefined ||
    p.minDiscount !== undefined ||
    p.withCoupon
  );
}

interface RpcSearchResult {
  total: number;
  hits: ProductDoc[];
  facets: {
    stores?: Record<string, number>;
    category?: Record<string, number>;
    attrs?: Record<string, Record<string, number>>;
    discount?: Record<string, number>;
    coupon?: number;
    price?: Partial<PriceStats>;
  };
  corrected?: string;
}

/**
 * Busca com facetas disjuntivas (a contagem de cada grupo ignora o próprio filtro).
 * Retorna null se o banco não estiver configurado.
 */
export async function searchProducts(p: SearchParams): Promise<SearchResult | null> {
  // Roda só no servidor: a chave de serviço tem tempo limite maior que o papel anônimo (3 s).
  const db = serviceDb() ?? publicDb();
  if (!db) return null;

  const started = Date.now();
  const call = () =>
    db.rpc("search_products", {
      p_q: p.q,
      p_brands: [],
      p_stores: p.facets.stores,
      p_categories: p.facets.category,
      p_min_price: p.minPrice ?? null,
      p_max_price: p.maxPrice ?? null,
      p_sort: p.sort,
      p_page: p.page,
      p_page_size: PAGE_SIZE,
      p_attrs: p.attrs,
      p_min_discount: p.minDiscount ?? null,
      p_with_coupon: p.withCoupon,
    } as never);
  let { data, error } = await call();
  if (error) ({ data, error } = await call()); // uma nova tentativa
  if (error) throw new Error(`search_products: ${error.message || error.code}`);

  let r = data as unknown as RpcSearchResult;
  let relaxed: string | undefined;
  // Sem resultado e sem filtros: tira as palavras do fim ("notebook para estudar" → "notebook"), até 3 tentativas
  if ((r.total ?? 0) === 0 && p.page === 1 && !hasActiveFilters(p)) {
    const words = p.q.split(/\s+/).filter(Boolean);
    for (let n = words.length - 1; n >= 1 && words.length - n <= 3; n--) {
      const kept = words.slice(0, n);
      while (kept.length > 1 && /^(para|pra|de|da|do|das|dos|com|sem|e|ou|a|o|em|no|na)$/i.test(kept[kept.length - 1]!)) kept.pop();
      const q2 = kept.join(" ");
      if (q2.replace(/[^\p{L}\p{N}]/gu, "").length < 2) break;
      const again = await db.rpc("search_products", { p_q: q2, p_brands: [], p_stores: [], p_categories: [], p_min_price: null, p_max_price: null,
        p_sort: p.sort, p_page: 1, p_page_size: PAGE_SIZE, p_attrs: {}, p_min_discount: null, p_with_coupon: false } as never);
      const r2 = again.data as unknown as RpcSearchResult | null;
      if (!again.error && r2 && (r2.total ?? 0) > 0) { r = r2; relaxed = r2.corrected || q2; break; }
    }
  }
  const pr = r.facets?.price;
  return {
    hits: r.hits ?? [],
    totalHits: r.total ?? 0,
    totalPages: Math.ceil((r.total ?? 0) / PAGE_SIZE),
    facetDistribution: {
      stores: r.facets?.stores ?? {},
      category: r.facets?.category ?? {},
    },
    attrDistribution: r.facets?.attrs ?? {},
    discount: r.facets?.discount ?? {},
    couponCount: Number(r.facets?.coupon ?? 0),
    price:
      pr && pr.min != null && pr.max != null
        ? { min: Number(pr.min), max: Number(pr.max), p25: Number(pr.p25), p50: Number(pr.p50), p75: Number(pr.p75) }
        : null,
    processingTimeMs: Date.now() - started,
    corrected: relaxed ?? (r.corrected && normalize(r.corrected) !== normalize(p.q) ? r.corrected : undefined),
  };
}

/** Faixas de preço "amigáveis" a partir dos quartis (ex.: até R$ 100, R$ 100–250, ...). */
export function priceRanges(s: PriceStats | null): { min?: number; max?: number }[] {
  if (!s || !(s.max > 0)) return [];
  const nice = (v: number) => {
    if (v <= 0) return 0;
    const mag = 10 ** Math.floor(Math.log10(v));
    const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
    return Math.round(steps.reduce((best, st) => (Math.abs(st * mag - v) < Math.abs(best * mag - v) ? st : best), 1) * mag);
  };
  const cuts = [...new Set([nice(s.p25), nice(s.p50), nice(s.p75)])].filter((c) => c > (s.min ?? 0) && c < s.max).sort((a, b) => a - b);
  if (!cuts.length) return [];
  const out: { min?: number; max?: number }[] = [{ max: cuts[0] }];
  for (let i = 1; i < cuts.length; i++) out.push({ min: cuts[i - 1], max: cuts[i] });
  out.push({ min: cuts[cuts.length - 1] });
  return out;
}

const normalize = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Sugestões rápidas para o autocomplete. */
export async function suggest(q: string) {
  const db = serviceDb() ?? publicDb();
  if (!db || q.trim().length < 2) return [];
  const { data, error } = await db.rpc("suggest_products", { p_q: q, p_limit: 6 } as never);
  if (error) throw new Error(`suggest_products: ${error.message || error.code}`);
  return (data ?? []) as unknown as Pick<ProductDoc, "slug" | "title" | "minPrice" | "imageUrl" | "offerCount">[];
}
