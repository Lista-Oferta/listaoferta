import type { ProductDoc } from "@listaoferta/search";
import { getCategory } from "./catalog";
import { publicDb } from "./db";

/**
 * Produtos em destaque da home (RPC featured_products): desconto plausível, com imagem,
 * sem medicamentos; em "Todas" mistura no máximo 2 por categoria.
 */
export async function getDeals(categorySlug?: string | null, limit = 12) {
  const category = categorySlug ? await getCategory(categorySlug) : null;
  const db = publicDb();
  if (!db) return { category, products: [] as ProductDoc[] };
  const { data, error } = await db.rpc("featured_products" as never, { p_category_slug: category?.slug ?? null, p_limit: limit } as never);
  if (error) {
    console.error("[deals]", error.message || error.code);
    return { category, products: [] as ProductDoc[] };
  }
  return { category, products: (data ?? []) as unknown as ProductDoc[] };
}
