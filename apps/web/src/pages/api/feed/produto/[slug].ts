import type { APIRoute } from "astro";
import { feedProduct } from "../../../../lib/feed";
import { feedAuthorized } from "../../../../lib/security";

/** GET /api/feed/produto/{slug} — dados do produto no formato do feed (para o criador de posts). */
export const GET: APIRoute = async ({ params, site, request }) => {
  if (!(await feedAuthorized(request))) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const p = await feedProduct(String(params.slug ?? "").slice(0, 200), site!);
  if (!p) return Response.json({ error: "Produto não encontrado ou sem oferta." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json(p, { headers: { "Cache-Control": "private, max-age=300" } });
};
