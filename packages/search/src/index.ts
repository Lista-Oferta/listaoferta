import { Meilisearch } from "meilisearch";

export const PRODUCTS_INDEX = "products";

/** Documento indexado no Meilisearch (1 por produto canônico). */
export interface ProductDoc {
  id: string;
  slug: string;
  title: string;
  brand?: string;
  category?: string;
  categoryPath?: string[]; // ex: ["Eletrônicos", "Eletrônicos > Celulares"]
  stores: string[];
  minPrice: number | null;
  maxPrice: number | null;
  offerCount: number;
  discountPct?: number;
  imageUrl?: string;
  attributes?: Record<string, string | number | boolean>;
  updatedAt: number; // epoch seconds
}

export function createSearchClient(host: string, apiKey: string) {
  return new Meilisearch({ host, apiKey });
}

/** Configuração do índice: rode no deploy/ingest com a chave admin. */
export const productIndexSettings = {
  searchableAttributes: ["title", "brand", "category", "attributes"],
  filterableAttributes: ["brand", "category", "categoryPath", "stores", "minPrice", "discountPct", "offerCount"],
  sortableAttributes: ["minPrice", "discountPct", "updatedAt", "offerCount"],
  rankingRules: ["words", "typo", "proximity", "attribute", "sort", "exactness", "offerCount:desc"],
  synonyms: {
    celular: ["smartphone", "telefone"],
    smartphone: ["celular"],
    tv: ["televisao", "televisor", "smart tv"],
    notebook: ["laptop"],
    laptop: ["notebook"],
    geladeira: ["refrigerador"],
    refrigerador: ["geladeira"],
    tenis: ["sapatenis"],
  },
  typoTolerance: { minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 } },
  pagination: { maxTotalHits: 5000 },
};

export async function applyProductIndexSettings(client: Meilisearch) {
  await client.index(PRODUCTS_INDEX).updateSettings(productIndexSettings);
}
