import type { APIRoute } from "astro";
import { blogProductOk } from "../../../../lib/blog-rules";
import { parseSearchParams, searchProducts, type SortKey } from "../../../../lib/search";
import { feedAuthorized } from "../../../../lib/security";

/**
 * GET /api/feed/blog/produtos?q=air+fryer[&categoria=slug][&de=100][&ate=500][&ordem=menor-preco]
 * Produtos que passam nas regras do blog (ativos, com foto, preço válido), para o gerador escolher o tema e os blocos.
 */
export const GET: APIRoute = async ({ url, request }) => {
  if (!(await feedAuthorized(request))) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const params = parseSearchParams(new URL("https://x/"));
  params.q = (url.searchParams.get("q") ?? "").slice(0, 80);
  const cat = url.searchParams.get("categoria");
  if (cat && /^[a-z0-9-]{1,80}$/.test(cat)) params.facets.category = [cat];
  params.minPrice = Number(url.searchParams.get("de")) || undefined;
  params.maxPrice = Number(url.searchParams.get("ate")) || undefined;
  const sort = url.searchParams.get("ordem") as SortKey | null;
  if (sort) params.sort = sort;
  const r = await searchProducts(params).catch(() => null);
  const items = (r?.hits ?? []).filter(blogProductOk).slice(0, 24).map((h) => ({
    slug: h.slug,
    title: h.title,
    price: h.minPrice,
    stores: h.stores,
    offers: h.offerCount,
    discount: h.discountPct ?? 0,
  }));
  return Response.json({ total: r?.totalHits ?? 0, items }, { headers: { "Cache-Control": "no-store" } });
};
