import type { APIRoute } from "astro";
import { LIMITS, appError, preflight, publicJson, toCoupon } from "../../../lib/app-api";
import { getCoupons } from "../../../lib/catalog";
import { rateLimited } from "../../../lib/security";

/**
 * GET /api/app/cupons — cupons válidos, na mesma ordem e sem repetir, como a página /cupons do site.
 * Uma consulta; cache de borda de 10 min.
 */
export const GET: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  try {
    const coupons = await getCoupons({ limit: LIMITS.couponsPage });
    return publicJson(request, coupons.map(toCoupon), 600);
  } catch (e) {
    console.error("[api/app/cupons]", e);
    return appError(request, "Não foi possível carregar os cupons.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
