/**
 * Camada de busca do site.
 *
 * Implementação atual: Postgres (Supabase) via RPC `search_products` / `suggest_products`
 * (migration 20261128020000_postgres_search.sql). Para voltar ao Meilisearch no futuro,
 * basta reimplementar `searchProducts` e `suggest` mantendo os mesmos tipos de retorno —
 * as páginas não dependem do motor de busca.
 */
import type { ProductDoc } from "@listaoferta/search";
import { publicDb, serviceDb } from "./db";

export const PAGE_SIZE = 24;

/** Facetas multi-seleção (OR dentro do grupo, AND entre grupos). */
export const FACETS = {
  brand: "Marca",
  stores: "Loja",
  category: "Categoria",
} as const;
export type FacetKey = keyof typeof FACETS;

export const SORTS = {
  relevancia: { label: "Mais relevantes" },
  "menor-preco": { label: "Menor preço" },
  "maior-preco": { label: "Maior preço" },
  desconto: { label: "Maior desconto" },
  recentes: { label: "Mais recentes" },
} as const;
export type SortKey = keyof typeof SORTS;

export interface SearchParams {
  q: string;
  page: number;
  sort: SortKey;
  facets: Record<FacetKey, string[]>;
  minPrice?: number;
  maxPrice?: number;
}

export interface SearchResult {
  hits: ProductDoc[];
  totalHits: number;
  totalPages: number;
  facetDistribution: Record<FacetKey, Record<string, number>>;
  processingTimeMs: number;
  /** Termo corrigido quando a busca original não encontrou nada (erro de digitação). */
  corrected?: string;
}

export function parseSearchParams(url: URL): SearchParams {
  const sp = url.searchParams;
  const sort = (sp.get("ordem") ?? "relevancia") as SortKey;
  const num = (v: string | null) => (v && !Number.isNaN(Number(v)) ? Number(v) : undefined);
  return {
    q: (sp.get("q") ?? "").trim().slice(0, 200),
    page: Math.max(1, Math.min(200, Number(sp.get("pagina")) || 1)),
    sort: sort in SORTS ? sort : "relevancia",
    facets: {
      brand: sp.getAll("marca"),
      stores: sp.getAll("loja"),
      category: sp.getAll("categoria"),
    },
    minPrice: num(sp.get("preco_min")),
    maxPrice: num(sp.get("preco_max")),
  };
}

/** Nome do parâmetro de URL para cada faceta (URLs em português). */
export const FACET_PARAM: Record<FacetKey, string> = {
  brand: "marca",
  stores: "loja",
  category: "categoria",
};

interface RpcSearchResult {
  total: number;
  hits: ProductDoc[];
  facets: Partial<Record<FacetKey, Record<string, number>>>;
  corrected?: string;
}

/**
 * Busca com facetas disjuntivas (a contagem de cada grupo ignora o próprio filtro).
 * Retorna null se o banco não estiver configurado.
 */
export async function searchProducts(p: SearchParams): Promise<SearchResult | null> {
  // Roda só no servidor: a chave de serviço tem tempo limite maior que o papel anônimo (3 s),
  // o que evita erro quando o banco está ocupado (ex.: durante a sincronização com as lojas).
  const db = serviceDb() ?? publicDb();
  if (!db) return null;

  const started = Date.now();
  const call = () => db.rpc("search_products", {
    p_q: p.q,
    p_brands: p.facets.brand,
    p_stores: p.facets.stores,
    p_categories: p.facets.category,
    p_min_price: p.minPrice ?? null,
    p_max_price: p.maxPrice ?? null,
    p_sort: p.sort,
    p_page: p.page,
    p_page_size: PAGE_SIZE,
  } as never);
  let { data, error } = await call();
  if (error) ({ data, error } = await call()); // uma nova tentativa
  if (error) throw new Error(`search_products: ${error.message || error.code}`);

  const r = data as unknown as RpcSearchResult;
  return {
    hits: r.hits ?? [],
    totalHits: r.total ?? 0,
    totalPages: Math.ceil((r.total ?? 0) / PAGE_SIZE),
    facetDistribution: {
      brand: r.facets?.brand ?? {},
      stores: r.facets?.stores ?? {},
      category: r.facets?.category ?? {},
    },
    processingTimeMs: Date.now() - started,
    corrected: r.corrected && normalize(r.corrected) !== normalize(p.q) ? r.corrected : undefined,
  };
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
