import type { APIRoute } from "astro";
import { appError, preflight, publicJson, storeLogo } from "../../../lib/app-api";
import { publicDb } from "../../../lib/db";
import { rateLimited } from "../../../lib/security";

interface Suggest {
  corrected?: string;
  terms?: string[];
  categories?: { name: string; path: string; products: number; parent?: string }[];
  brands?: { name: string }[];
  stores?: { name: string; slug: string; logo?: string; coupons: number }[];
  products?: { slug: string; title: string; minPrice: number | null; imageUrl?: string }[];
}

/**
 * GET /api/app/sugestoes?q= — o autocomplete da busca do site (rpc search_suggest, a mesma de /api/suggest):
 * termos, categorias, marcas, lojas e produtos. Cache de borda de 30 min.
 */
export const GET: APIRoute = async ({ request, url }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  const q = (url.searchParams.get("q") ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  const empty = { corrected: null, terms: [], categories: [], brands: [], stores: [], products: [] };
  if (q.length < 2) return publicJson(request, empty, 1800);
  try {
    const db = publicDb();
    if (!db) return publicJson(request, empty, 60);
    const { data, error } = await db.rpc("search_suggest" as never, { p_q: q } as never);
    if (error) throw new Error(error.message || error.code);
    const s = (data ?? {}) as Suggest;
    return publicJson(
      request,
      {
        corrected: s.corrected ?? null,
        terms: (s.terms ?? []).slice(0, 6),
        categories: (s.categories ?? []).slice(0, 5).map((c) => ({ name: c.name, path: c.path, count: c.products, parent: c.parent ?? null })),
        brands: (s.brands ?? []).slice(0, 5).map((b) => ({ name: b.name })),
        stores: (s.stores ?? []).slice(0, 5).map((x) => ({ name: x.name, slug: x.slug, logo: storeLogo(x.slug, x.logo) })),
        products: (s.products ?? []).slice(0, 6).map((p) => ({ slug: p.slug, title: p.title, image: p.imageUrl ?? null, price: p.minPrice })),
      },
      1800,
    );
  } catch (e) {
    console.error("[api/app/sugestoes]", e);
    return publicJson(request, empty, 60);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
