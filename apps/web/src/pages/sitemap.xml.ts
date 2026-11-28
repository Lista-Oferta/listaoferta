import type { APIRoute } from "astro";
import { publicDb } from "../lib/db";
import { PRODUCTS_PER_SITEMAP, sitemapindex, xmlResponse } from "../lib/sitemap";

/** Índice: páginas fixas/categorias + N arquivos de produtos. */
export const GET: APIRoute = async ({ site }) => {
  const db = publicDb();
  let total = 0;
  if (db) {
    const { data } = await db.rpc("sitemap_product_count" as never);
    total = Number(data ?? 0);
  }
  const files = Math.max(1, Math.ceil(total / PRODUCTS_PER_SITEMAP));
  const locs = [new URL("/sitemap-paginas.xml", site).href];
  for (let i = 1; i <= files; i++) locs.push(new URL(`/sitemap-produtos-${i}.xml`, site).href);
  return xmlResponse(sitemapindex(locs));
};
