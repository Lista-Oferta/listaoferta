import type { APIRoute } from "astro";
import { categoryUrl, getCategories } from "../lib/catalog";
import { publicDb } from "../lib/db";
import { urlset, xmlResponse } from "../lib/sitemap";

export const GET: APIRoute = async ({ site }) => {
  const urls = [
    { loc: new URL("/", site).href, priority: "1.0" },
    { loc: new URL("/cupons", site).href, priority: "0.9" },
  ];
  for (const c of await getCategories()) {
    if (c.products > 0) urls.push({ loc: new URL(categoryUrl(c), site).href, priority: "0.8" });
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
  return xmlResponse(urlset(urls));
};
