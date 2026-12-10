import type { APIRoute } from "astro";
import { publicDb, serviceDb } from "../lib/db";
import { PRODUCTS_PER_SITEMAP, urlset, xmlResponse } from "../lib/sitemap";

export const GET: APIRoute = async ({ params, site }) => {
  const n = Number(params.n);
  if (!Number.isInteger(n) || n < 1 || n > 500) return new Response("Not found", { status: 404 });
  const db = serviceDb() ?? publicDb(); // sem o limite de 3 s da chave pública
  if (!db) return new Response("Indisponível", { status: 503 });

  const { data, error } = await db.rpc("sitemap_products" as never, { p_page: n, p_size: PRODUCTS_PER_SITEMAP } as never);
  if (error) {
    console.error("[sitemap]", error.message || error.code);
    // página além do fim (consulta pesada que estoura o tempo) → 404; senão erro temporário
    const { data: total } = await db.rpc("sitemap_product_count" as never);
    if (typeof total === "number" && n > Math.ceil(total / PRODUCTS_PER_SITEMAP)) return new Response("Not found", { status: 404 });
    return new Response("Indisponível", { status: 503, headers: { "Retry-After": "300" } });
  }
  const rows = (data ?? []) as unknown as [string, string][];
  if (!rows.length) return new Response("Not found", { status: 404 });
  return xmlResponse(urlset(rows.map(([slug, lastmod]) => ({ loc: new URL(`/produto/${slug}`, site).href, lastmod, priority: "0.6" }))));
};
