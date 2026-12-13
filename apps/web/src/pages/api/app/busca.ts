import type { APIRoute } from "astro";
import { LIMITS, appError, preflight, publicJson, toOfferLists } from "../../../lib/app-api";
import { getCategories } from "../../../lib/catalog";
import { getCouponStores } from "../../../lib/home";
import { parseSearchParams, searchProducts } from "../../../lib/search";
import { rateLimited } from "../../../lib/security";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * GET /api/app/busca?q=termo — a mesma busca do site (search_products, sinônimos e ordem),
 * só a 1ª página, até LIMITS.search produtos. Se o termo for o nome de uma categoria
 * (o app abre a busca ao tocar numa categoria), vira filtro de categoria.
 * Cache de borda de 30 min (o app padroniza o termo: minúsculas, 1 espaço).
 */
export const GET: APIRoute = async ({ request, url }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  const q = (url.searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  if (q.length < 2) return publicJson(request, [], 1800);
  try {
    const params = parseSearchParams(new URL(`https://x/?q=${encodeURIComponent(q)}`));
    const cat = (await getCategories()).find((c) => c.parent_id === null && (norm(c.name) === norm(q) || c.slug === norm(q)));
    if (cat) {
      params.q = "";
      params.facets.category = [cat.slug];
    }
    const [result, couponStores] = await Promise.all([searchProducts(params), getCouponStores()]);
    const [offers] = await toOfferLists([(result?.hits ?? []).slice(0, LIMITS.search)], couponStores);
    return publicJson(request, offers ?? [], 1800);
  } catch (e) {
    console.error("[api/app/busca]", e);
    return appError(request, "A busca está indisponível agora. Tente de novo.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
