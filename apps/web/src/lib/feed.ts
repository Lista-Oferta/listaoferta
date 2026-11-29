/**
 * Feed de produtos para ferramentas externas (ex.: apps/studio, criador de posts).
 * Formato estável e independente do banco: é o "contrato" da fonte ListaOferta.
 */
import { getCoupons } from "./catalog";
import { publicDb, serviceDb } from "./db";

export interface FeedProduct {
  slug: string;
  url: string;
  title: string;
  brand: string | null;
  category: string | null;
  image: string | null;
  price: number;
  listPrice: number | null;
  discountPct: number;
  store: { name: string; slug: string; logo: string | null; color: string | null };
  storeCount: number;
  installments: string | null;
  freeShipping: boolean;
  coupon: { code: string | null; title: string } | null;
  attrs: Record<string, string>;
}

interface Row {
  slug: string;
  title: string;
  image_url: string | null;
  attrs: Record<string, unknown> | null;
  brands: { name: string } | null;
  categories: { name: string } | null;
  offers: {
    price: number;
    list_price: number | null;
    installments: string | null;
    shipping_price: number | null;
    in_stock: boolean;
    stores: { name: string; slug: string; logo_url: string | null; brand_color: string | null } | null;
  }[];
}

const SELECT = `slug, title, image_url, attrs, brands(name), categories!category_id(name),
  offers(price, list_price, installments, shipping_price, in_stock, stores(name, slug, logo_url, brand_color))`;

async function toFeed(r: Row, site: URL): Promise<FeedProduct | null> {
  const offers = r.offers.filter((o) => o.in_stock && o.stores).sort((a, b) => Number(a.price) - Number(b.price));
  const best = offers[0];
  if (!best) return null;
  const list = best.list_price && Number(best.list_price) > Number(best.price) ? Number(best.list_price) : null;
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.attrs ?? {})) if (v != null && v !== "") attrs[k] = Array.isArray(v) ? v.join(", ") : String(v);
  const brandAttr = r.attrs?.marca;
  const coupons = await getCoupons({ storeSlug: best.stores!.slug, limit: 1 }).catch(() => []);
  return {
    slug: r.slug,
    url: new URL(`/produto/${r.slug}`, site).href,
    title: r.title,
    brand: (Array.isArray(brandAttr) ? String(brandAttr[0]) : (brandAttr as string | undefined)) ?? r.brands?.name ?? null,
    category: r.categories?.name ?? null,
    image: r.image_url,
    price: Number(best.price),
    listPrice: list,
    discountPct: list ? Math.round((1 - Number(best.price) / list) * 100) : 0,
    store: { name: best.stores!.name, slug: best.stores!.slug, logo: best.stores!.logo_url, color: best.stores!.brand_color },
    storeCount: new Set(offers.map((o) => o.stores!.slug)).size,
    installments: best.installments,
    freeShipping: best.shipping_price === 0,
    coupon: coupons[0] ? { code: coupons[0].code, title: coupons[0].title } : null,
    attrs,
  };
}

export async function feedProduct(slug: string, site: URL) {
  const db = publicDb();
  if (!db) return null;
  const { data } = await db.from("products").select(SELECT).eq("slug", slug).maybeSingle();
  if (!data) {
    const { data: red } = await db.from("product_redirects").select("products(slug)").eq("slug", slug).maybeSingle();
    const to = (red as { products?: { slug: string } } | null)?.products?.slug;
    if (to && to !== slug) return feedProduct(to, site);
    return null;
  }
  return toFeed(data as unknown as Row, site);
}

/** Candidatos para post automático: bom desconto, com foto, preço mínimo. */
export async function feedDeals(opts: { minDiscount: number; minPrice: number; exclude: string[]; limit: number }, site: URL) {
  const db = serviceDb() ?? publicDb(); // sem o limite de 3 s da chave pública
  if (!db) return [];
  let q = db
    .from("products")
    .select("slug")
    .gt("offer_count", 0)
    .gte("discount_pct", opts.minDiscount)
    .lte("discount_pct", 80) // acima disso costuma ser preço "de" inflado
    .gte("min_price", opts.minPrice)
    .not("image_url", "is", null)
    .order("discount_pct", { ascending: false })
    .limit(200);
  if (opts.exclude.length) q = q.not("slug", "in", `(${opts.exclude.slice(0, 300).map((s) => `"${s}"`).join(",")})`);
  const { data } = await q;
  // sorteia entre os 200 melhores para variar os posts
  const pool = ((data ?? []) as { slug: string }[]).map((r) => r.slug).sort(() => Math.random() - 0.5).slice(0, opts.limit * 3);
  const out: FeedProduct[] = [];
  for (const slug of pool) {
    if (out.length >= opts.limit) break;
    const p = await feedProduct(slug, site);
    if (p && p.image?.startsWith("https://") && p.discountPct >= opts.minDiscount) out.push(p);
  }
  return out;
}
