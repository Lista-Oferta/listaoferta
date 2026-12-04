import type { APIRoute } from "astro";
import { feedDeals, feedHighlights, feedStoreDeals } from "../../../lib/feed";
import { feedAuthorized } from "../../../lib/security";

/**
 * GET /api/feed/ofertas?desconto_min=25&preco_min=30&limite=5&excluir=slug1,slug2[&fonte=destaques|loja][&lojas=adidas,friopecas][&sem_lojas=kabum][&min_lojas=2]
 * Ofertas boas para post automático. fonte=destaques: das vitrines da home (campeões de venda, KaBuM, adidas);
 * fonte=loja: maiores descontos das lojas em "lojas". lojas/sem_lojas: slug da loja do melhor preço.
 * Sempre sem comida e sem medicamento (allowedForPost).
 */
export const GET: APIRoute = async ({ url, site, request }) => {
  if (!(await feedAuthorized(request))) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const n = (k: string, d: number, max: number) => Math.min(max, Math.max(0, Number(url.searchParams.get(k)) || d));
  const exclude = (url.searchParams.get("excluir") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,200}$/.test(s));
  const opts = { minDiscount: n("desconto_min", 25, 90), minPrice: n("preco_min", 30, 100000), limit: n("limite", 5, 10) || 5, exclude };
  const slugs = (k: string) => (url.searchParams.get(k) ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,60}$/.test(s)).slice(0, 20);
  const f = { ...opts, stores: slugs("lojas"), skipStores: slugs("sem_lojas"), minStores: n("min_lojas", 1, 5) || 1 };
  const fonte = url.searchParams.get("fonte");
  const items = fonte === "destaques" ? await feedHighlights(f, site!) : fonte === "loja" ? await feedStoreDeals(f, site!) : await feedDeals(f, site!);
  return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
};
