import type { APIRoute } from "astro";
import { feedSimilar } from "../../../../lib/feed";
import { feedAuthorized } from "../../../../lib/security";

/** GET /api/feed/parecidos/{slug}?n=2 — modelos parecidos (mesmo tipo e faixa de preço, outras marcas) para o post "comparar modelos". */
export const GET: APIRoute = async ({ params, site, request, url }) => {
  if (!(await feedAuthorized(request))) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const n = Math.min(3, Math.max(1, Number(url.searchParams.get("n")) || 2));
  const items = await feedSimilar(String(params.slug ?? "").slice(0, 200), n, site!);
  return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
};
