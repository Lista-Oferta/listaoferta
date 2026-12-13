import type { APIRoute } from "astro";
import type { ProductDoc } from "@listaoferta/search";
import { LIMITS, appError, preflight, publicJson, toOfferLists } from "../../../../lib/app-api";
import { DESTAQUES_KEYS, PARTNER_KEYS, destaquesFrom, partnerFrom, readCache } from "../../../../lib/home";
import { rateLimited } from "../../../../lib/security";

/**
 * GET /api/app/jogos/ofertas — produtos para os jogos do app ("Qual é mais barato?").
 * Vêm das vitrines já curadas da home (produtos conhecidos, com foto boa e preços variados).
 * Uma consulta ao home_cache + 1 das melhores ofertas; cache de borda de 1 h.
 */
export const GET: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  try {
    const m = await readCache([...new Set([...DESTAQUES_KEYS, ...PARTNER_KEYS, "section:ate-500", "section:adidas"])]);
    const pool = [...destaquesFrom(m), ...((m.get("section:ate-500") as ProductDoc[]) ?? []), ...partnerFrom(m), ...((m.get("section:adidas") as ProductDoc[]) ?? [])];
    const unique = pool.filter((p, i) => p && pool.findIndex((x) => x?.id === p.id) === i).slice(0, LIMITS.game);
    const [offers] = await toOfferLists([unique], []);
    return publicJson(request, offers ?? [], 3600);
  } catch (e) {
    console.error("[api/app/jogos/ofertas]", e);
    return appError(request, "Não foi possível carregar o jogo agora.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
