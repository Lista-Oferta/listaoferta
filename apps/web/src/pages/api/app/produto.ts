import type { APIRoute } from "astro";
import { appError, preflight, publicJson, SITE, storeLogo, toCoupon } from "../../../lib/app-api";
import type { Coupon } from "../../../lib/catalog";
import { publicDb } from "../../../lib/db";
import { ALCOHOL_ROOT } from "../../../lib/disclaimers";
import { OFFICIAL_STORES } from "../../../lib/menu";
import { attrLabel, categoryFilters } from "../../../lib/search";
import { rateLimited } from "../../../lib/security";

/**
 * GET /api/app/produto?slug=... — a página de produto do site, para o app: foto, ficha, cupons e
 * a comparação de lojas (uma linha por loja, a oferta mais barata dela, cada uma com o seu /go/o/{id}).
 * Mesma consulta da página /produto/[slug] (1 chamada) + 1 para os cupons das lojas.
 * Produto fundido em outro (product_redirects) ou retirado com substituto (product_gone): devolve o substituto.
 * Cache de borda de 30 min.
 */

interface Row {
  id: string;
  price: number;
  list_price: number | null;
  installments: { count: number; value: number; interest: boolean } | null;
  shipping_price: number | null;
  in_stock: boolean;
  stores: { id: number; name: string; slug: string; logo_url: string | null; brand_color: string | null } | null;
}

interface Product {
  slug: string;
  title: string;
  description: string | null;
  image_url: string | null;
  attrs: Record<string, string | string[]> | null;
  brands: { name: string } | null;
  categories: { name: string; path: string; slug: string } | null;
  offers: Row[];
}

const SELECT = `slug, title, description, image_url, attrs, brands(name), categories!category_id(name, path, slug),
  offers(id, price, list_price, installments, shipping_price, in_stock, stores(id, name, slug, logo_url, brand_color))`;

const SLUG = /^[a-z0-9][a-z0-9-]{0,199}$/;

export const GET: APIRoute = async ({ request, url }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  const slug = (url.searchParams.get("slug") ?? "").trim().toLowerCase();
  if (!SLUG.test(slug)) return appError(request, "Produto não encontrado.", 404, true);
  const db = publicDb();
  if (!db) return appError(request, "Não foi possível carregar agora.", 503, true);

  try {
    const load = (s: string) => db.from("products").select(SELECT).eq("slug", s).maybeSingle();
    let { data, error } = await load(slug);
    if (error && !data) throw error;
    if (!data) {
      // fundido em outro ou retirado com um parecido: entrega o que ficou no lugar (o app troca o endereço)
      // (tabelas fora dos tipos gerados do banco, como na página do site: daí os "as never")
      const { data: red } = await db.from("product_redirects" as never).select("products(slug)").eq("slug" as never, slug as never).maybeSingle();
      let to = (red as { products?: { slug: string } } | null)?.products?.slug;
      if (!to) {
        const { data: gone } = await db.from("product_gone" as never).select("target_slug").eq("slug" as never, slug as never).maybeSingle();
        to = (gone as { target_slug?: string | null } | null)?.target_slug ?? undefined;
      }
      if (to) ({ data, error } = await load(to));
      if (error && !data) throw error;
    }
    if (!data) return appError(request, "Esse produto saiu do catálogo.", 404, true);
    const p = data as unknown as Product;

    // Uma linha por loja (a oferta mais barata em estoque), da mais barata para a mais cara.
    const inStock = p.offers.filter((o) => o.in_stock).sort((a, b) => Number(a.price) - Number(b.price));
    const byStore = new Map<string, { o: Row; options: number }>();
    for (const o of inStock) {
      const k = o.stores?.slug ?? o.id;
      const cur = byStore.get(k);
      if (cur) cur.options++;
      else byStore.set(k, { o, options: 1 });
    }
    const offers = [...byStore.values()].map(({ o, options }) => {
      const list = o.list_price && Number(o.list_price) > Number(o.price) ? Number(o.list_price) : null;
      return {
        id: o.id,
        store: o.stores?.name ?? "Loja",
        storeSlug: o.stores?.slug ?? "",
        logo: o.stores ? storeLogo(o.stores.slug, o.stores.logo_url) : "",
        color: o.stores?.brand_color ?? null,
        official: !!o.stores && OFFICIAL_STORES.has(o.stores.name),
        price: Number(o.price),
        oldPrice: list,
        installments: o.installments ?? null,
        shipping: o.shipping_price == null ? null : Number(o.shipping_price),
        options,
        goUrl: `${SITE}/go/o/${o.id}`,
      };
    });

    // Ficha técnica na ordem dos filtros da categoria (como a página do site).
    const cat = p.categories;
    const order = categoryFilters(cat?.slug).map((f) => f.key);
    const rank = (k: string) => (order.indexOf(k) + 999) % 1000;
    const specs = Object.entries(p.attrs ?? {})
      .filter(([k]) => k !== "marca")
      .sort((a, b) => rank(a[0]) - rank(b[0]))
      .slice(0, 20)
      .map(([k, v]) => ({ label: attrLabel(k, cat?.slug), value: Array.isArray(v) ? v.join(", ") : String(v) }));
    const brandAttr = p.attrs?.marca;
    const brand = (Array.isArray(brandAttr) ? brandAttr[0] : brandAttr) ?? p.brands?.name ?? null;

    // Cupons ativos das lojas deste produto (os 3 melhores), como a lateral do site.
    const storeIds = [...new Set(inStock.map((o) => o.stores?.id).filter((n): n is number => !!n))].slice(0, 20);
    let coupons: ReturnType<typeof toCoupon>[] = [];
    if (storeIds.length) {
      const { data: cs } = await db
        .from("coupons")
        .select("id, code, title, description, discount_type, discount_value, expires_at, stores!inner(name, slug, logo_url, website_url)")
        .in("store_id", storeIds)
        .eq("is_active", true)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order("score", { ascending: false, nullsFirst: false })
        .limit(3);
      coupons = ((cs ?? []) as unknown as Coupon[]).map(toCoupon);
    }

    const best = offers[0];
    return publicJson(
      request,
      {
        slug: p.slug,
        title: p.title,
        image: p.image_url ?? "",
        brand,
        description: p.description ? p.description.slice(0, 1500) : null,
        category: cat ? { name: cat.name, path: cat.path } : null,
        alcohol: !!cat?.path.startsWith(ALCOHOL_ROOT),
        price: best?.price ?? null,
        oldPrice: best?.oldPrice ?? null,
        storeCount: offers.length,
        offers,
        specs,
        coupons,
        siteUrl: `${SITE}/produto/${p.slug}`,
      },
      1800,
    );
  } catch (e) {
    console.error("[api/app/produto]", e instanceof Error ? e.message : JSON.stringify(e));
    return appError(request, "Não foi possível carregar agora.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
