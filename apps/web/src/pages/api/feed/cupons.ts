import type { APIRoute } from "astro";
import { feedCoupons } from "../../../lib/feed";
import { feedAuthorized } from "../../../lib/security";

/** GET /api/feed/cupons?limite=6 — cupons ativos (maior nota, 1 por loja, com código primeiro) para o post semanal de cupons. */
export const GET: APIRoute = async ({ request, url }) => {
  if (!(await feedAuthorized(request))) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const limit = Math.min(10, Math.max(1, Number(url.searchParams.get("limite")) || 6));
  return Response.json({ items: await feedCoupons(limit) }, { headers: { "Cache-Control": "no-store" } });
};
