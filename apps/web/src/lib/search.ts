import { createSearchClient, PRODUCTS_INDEX, type ProductDoc } from "@listaoferta/search";
import { getEnv } from "./env";

export const PAGE_SIZE = 24;

/** Facetas multi-seleção (OR dentro do grupo, AND entre grupos). */
export const FACETS = {
  brand: "Marca",
  stores: "Loja",
  category: "Categoria",
} as const;
export type FacetKey = keyof typeof FACETS;

export const SORTS = {
  relevancia: { label: "Mais relevantes", value: undefined },
  "menor-preco": { label: "Menor preço", value: ["minPrice:asc"] },
  "maior-preco": { label: "Maior preço", value: ["minPrice:desc"] },
  desconto: { label: "Maior desconto", value: ["discountPct:desc"] },
  recentes: { label: "Mais recentes", value: ["updatedAt:desc"] },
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

const quote = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

function buildFilter(p: SearchParams, exclude?: FacetKey): string[] {
  const filters: string[] = [];
  for (const key of Object.keys(FACETS) as FacetKey[]) {
    if (key === exclude) continue;
    const values = p.facets[key];
    if (values.length) filters.push(`${key} IN [${values.map(quote).join(", ")}]`);
  }
  if (p.minPrice !== undefined) filters.push(`minPrice >= ${p.minPrice}`);
  if (p.maxPrice !== undefined) filters.push(`minPrice <= ${p.maxPrice}`);
  return filters;
}

/**
 * Busca com facetas "disjuntivas": a contagem de cada grupo ignora o próprio filtro,
 * então o usuário vê quantos itens teria ao marcar outra marca além da já marcada.
 * Tudo vai em um único multiSearch (1 requisição).
 * Retorna null se o Meilisearch não estiver configurado.
 */
export async function searchProducts(p: SearchParams): Promise<SearchResult | null> {
  const { MEILI_HOST, MEILI_SEARCH_KEY } = getEnv();
  if (!MEILI_HOST || !MEILI_SEARCH_KEY) return null;

  const client = createSearchClient(MEILI_HOST, MEILI_SEARCH_KEY);
  const facetKeys = Object.keys(FACETS) as FacetKey[];
  const activeFacets = facetKeys.filter((k) => p.facets[k].length);
  const inactiveFacets = facetKeys.filter((k) => !p.facets[k].length);

  const { results } = await client.multiSearch({
    queries: [
      {
        indexUid: PRODUCTS_INDEX,
        q: p.q,
        filter: buildFilter(p),
        facets: inactiveFacets,
        sort: SORTS[p.sort].value ? [...SORTS[p.sort].value!] : undefined,
        page: p.page,
        hitsPerPage: PAGE_SIZE,
      },
      ...activeFacets.map((key) => ({
        indexUid: PRODUCTS_INDEX,
        q: p.q,
        filter: buildFilter(p, key),
        facets: [key],
        hitsPerPage: 0,
      })),
    ],
  });

  const [main, ...facetQueries] = results;
  const facetDistribution = { ...(main?.facetDistribution ?? {}) } as SearchResult["facetDistribution"];
  facetQueries.forEach((r, i) => {
    const key = activeFacets[i]!;
    facetDistribution[key] = r.facetDistribution?.[key] ?? {};
  });

  return {
    hits: (main?.hits ?? []) as ProductDoc[],
    totalHits: main?.totalHits ?? 0,
    totalPages: main?.totalPages ?? 0,
    facetDistribution,
    processingTimeMs: main?.processingTimeMs ?? 0,
  };
}

/** Sugestões rápidas para o autocomplete. */
export async function suggest(q: string) {
  const { MEILI_HOST, MEILI_SEARCH_KEY } = getEnv();
  if (!MEILI_HOST || !MEILI_SEARCH_KEY || !q) return [];
  const client = createSearchClient(MEILI_HOST, MEILI_SEARCH_KEY);
  const res = await client.index<ProductDoc>(PRODUCTS_INDEX).search(q, {
    limit: 6,
    attributesToRetrieve: ["slug", "title", "minPrice", "imageUrl", "offerCount"],
  });
  return res.hits;
}
