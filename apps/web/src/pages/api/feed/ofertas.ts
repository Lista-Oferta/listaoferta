import type { APIRoute } from "astro";
import { feedDeals } from "../../../lib/feed";

/**
 * GET /api/feed/ofertas?desconto_min=25&preco_min=30&limite=5&excluir=slug1,slug2
 * Ofertas boas para post automático (sorteadas entre as de maior desconto).
 */
export const GET: APIRoute = async ({ url, site }) => {
  const n = (k: string, d: number, max: number) => Math.min(max, Math.max(0, Number(url.searchParams.get(k)) || d));
  const exclude = (url.searchParams.get("excluir") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,200}$/.test(s));
  const items = await feedDeals({ minDiscount: n("desconto_min", 25, 90), minPrice: n("preco_min", 30, 100000), limit: n("limite", 5, 10) || 5, exclude }, site!);
  return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
};
