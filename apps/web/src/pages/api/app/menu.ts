import type { APIRoute } from "astro";
import { SITE, appError, preflight, publicJson, storeLogo } from "../../../lib/app-api";
import { getMenuCategories } from "../../../lib/catalog";
import { publicDb } from "../../../lib/db";
import { FEATURED_BRANDS, curateMenu } from "../../../lib/menu";
import { rateLimited } from "../../../lib/security";

/**
 * GET /api/app/menu — o menu do site no app: categorias (mesma ordem, nomes e subcategorias do menu do
 * site, `curateMenu`) e marcas em destaque (`FEATURED_BRANDS`). O app abre cada categoria e cada marca
 * com /api/app/produtos. Categorias vêm do cache por isolate do site; marcas, de 1 consulta em stores.
 * Cache de borda de 1 h.
 */
export const GET: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  try {
    const db = publicDb();
    const [tree, storesRes] = await Promise.all([
      getMenuCategories(),
      db
        ? db.from("stores").select("slug, name, logo_url").eq("is_active", true).eq("has_products", true).in("slug", FEATURED_BRANDS.map((b) => b.slug))
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (!tree.length) return appError(request, "O menu está indisponível agora. Tente de novo.", 503, true);
    if (storesRes.error) console.error("[api/app/menu] lojas", storesRes.error.message || storesRes.error.code);
    const stores = new Map(
      ((storesRes.data ?? []) as { slug: string; name: string; logo_url: string | null }[]).map((s) => [s.slug, s]),
    );

    const categories = curateMenu(tree).map((c) => ({
      slug: c.slug,
      path: c.path,
      name: c.label,
      image: c.image_url ? new URL(c.image_url, SITE).href : `${SITE}/images/cat/${c.slug}.webp`,
      count: c.products,
      children: c.children.map((s) => ({ slug: s.slug, path: s.path, name: s.name, count: s.products })),
    }));
    const brands = FEATURED_BRANDS.flatMap((b) => {
      const s = stores.get(b.slug);
      if (!s) return []; // regra: só marca com produtos (getFeaturedBrands em lib/menu.ts)
      return [{ slug: b.slug, name: b.name, storeName: s.name, tagline: b.tagline, color: b.color, logo: storeLogo(b.slug, s.logo_url) }];
    });
    return publicJson(request, { categories, brands }, 3600);
  } catch (e) {
    console.error("[api/app/menu]", e);
    return appError(request, "O menu está indisponível agora. Tente de novo.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
