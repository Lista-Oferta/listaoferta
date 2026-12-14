import type { APIRoute } from "astro";
import { categoryUrl, getCategories } from "../lib/catalog";
import { publicDb } from "../lib/db";
import { urlset, xmlResponse } from "../lib/sitemap";
import { BLOG_CATEGORIES, getPosts, postUrl } from "../lib/blog";

// Prioridade: home 1.0 > categorias principais 0.9 > subcategorias, cupons 0.8 > marcas, lojas 0.7 > blog 0.6 > produtos 0.5 (sitemap-produtos-[n]).
export const GET: APIRoute = async ({ site }) => {
  const urls = [
    { loc: new URL("/", site).href, priority: "1.0" },
    { loc: new URL("/cupons", site).href, priority: "0.8" },
    { loc: new URL("/ofertas-com-cupom", site).href, priority: "0.8" },
    { loc: new URL("/marcas", site).href, priority: "0.7" },
    { loc: new URL("/privacidade", site).href, priority: "0.2" },
    { loc: new URL("/exclusao-de-dados", site).href, priority: "0.1" },
  ];
  for (const c of await getCategories()) {
    if (c.products > 0) urls.push({ loc: new URL(categoryUrl(c), site).href, priority: c.parent_id == null ? "0.9" : "0.8" });
  }

  // Lojas com cupom ativo ou com produtos
  const db = publicDb();
  if (db) {
    const [stores, coupons, facets] = await Promise.all([
      db.from("stores").select("id, name, slug"),
      db.from("coupons").select("store_id").eq("is_active", true),
      db.from("home_cache").select("data").eq("key", "facets:all").maybeSingle(),
    ]);
    const withCoupons = new Set((coupons.data ?? []).map((c: { store_id: number }) => c.store_id));
    const withProducts = new Set(Object.keys(((facets.data as { data?: { stores?: Record<string, number> } } | null)?.data?.stores) ?? {}));
    for (const s of (stores.data ?? []) as { id: number; name: string; slug: string }[]) {
      if (withCoupons.has(s.id) || withProducts.has(s.name)) urls.push({ loc: new URL(`/loja/${s.slug}`, site).href, priority: "0.7" });
    }
  }
  // Blog
  const posts = await getPosts();
  if (posts.length) {
    urls.push({ loc: new URL("/blog", site).href, priority: "0.6" });
    const cats = new Set(posts.map((p) => p.data.category));
    for (const k of Object.keys(BLOG_CATEGORIES)) if (cats.has(k as never)) urls.push({ loc: new URL(`/blog/categoria/${k}`, site).href, priority: "0.5" });
    for (const p of posts) urls.push({ loc: new URL(postUrl(p), site).href, lastmod: (p.data.updated ?? p.data.date).toISOString().slice(0, 10), priority: "0.6" } as never);
  }
  return xmlResponse(urlset(urls));
};
