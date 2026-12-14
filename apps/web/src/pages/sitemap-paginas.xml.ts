import type { APIRoute } from "astro";
import { categoryUrl, getCategories } from "../lib/catalog";
import { publicDb } from "../lib/db";
import { urlset, xmlResponse } from "../lib/sitemap";
import { BLOG_CATEGORIES, getPosts, postUrl } from "../lib/blog";

type Url = { loc: string; lastmod?: string; priority: string };
const day = (d: string | Date) => new Date(d).toISOString().slice(0, 10);

// Prioridade: home, categorias, blog, cupons, marcas e lojas 1.0; produtos 0.5 (sitemap-produtos-[n]); páginas legais baixas.
// lastmod = data real da última mudança: vitrines/catálogo pela última atualização do home_cache (pg_cron refaz a cada 2–3 h),
// blog pelo post mais novo; páginas legais sem data (quase nunca mudam).
export const GET: APIRoute = async ({ site }) => {
  const db = publicDb();
  const [cats, posts, extra] = await Promise.all([
    getCategories(),
    getPosts(),
    db
      ? Promise.all([
          db.from("stores").select("id, name, slug"),
          db.from("coupons").select("store_id").eq("is_active", true),
          db.from("home_cache").select("data").eq("key", "facets:all").maybeSingle(),
          db.from("home_cache").select("updated_at").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
        ])
      : null,
  ]);
  const catalogDay = (extra?.[3].data as { updated_at?: string } | null)?.updated_at;
  const lastmod = catalogDay ? day(catalogDay) : undefined;
  const at = (path: string, priority = "1.0"): Url => ({ loc: new URL(path, site).href, lastmod, priority });

  const urls: Url[] = [
    at("/"),
    at("/cupons"),
    at("/ofertas-com-cupom"),
    at("/marcas"),
    { loc: new URL("/sobre", site).href, priority: "0.5" },
    { loc: new URL("/contato", site).href, priority: "0.4" },
    { loc: new URL("/privacidade", site).href, priority: "0.2" },
    { loc: new URL("/exclusao-de-dados", site).href, priority: "0.1" },
  ];
  for (const c of cats) if (c.products > 0) urls.push(at(categoryUrl(c)));

  // Lojas com cupom ativo ou com produtos
  if (extra) {
    const [stores, coupons, facets] = extra;
    const withCoupons = new Set((coupons.data ?? []).map((c: { store_id: number }) => c.store_id));
    const withProducts = new Set(Object.keys(((facets.data as { data?: { stores?: Record<string, number> } } | null)?.data?.stores) ?? {}));
    for (const s of (stores.data ?? []) as { id: number; name: string; slug: string }[]) {
      if (withCoupons.has(s.id) || withProducts.has(s.name)) urls.push(at(`/loja/${s.slug}`));
    }
  }

  // Blog: cada post pela própria data; início e categorias pelo post mais novo delas
  if (posts.length) {
    const postDay = (p: (typeof posts)[number]) => day(p.data.updated ?? p.data.date);
    const newest = (list: typeof posts) => list.map(postDay).sort().at(-1);
    urls.push({ loc: new URL("/blog", site).href, lastmod: newest(posts), priority: "1.0" });
    for (const k of Object.keys(BLOG_CATEGORIES)) {
      const inCat = posts.filter((p) => p.data.category === k);
      if (inCat.length) urls.push({ loc: new URL(`/blog/categoria/${k}`, site).href, lastmod: newest(inCat), priority: "1.0" });
    }
    for (const p of posts) urls.push({ loc: new URL(postUrl(p), site).href, lastmod: postDay(p), priority: "1.0" });
  }
  return xmlResponse(urlset(urls));
};
