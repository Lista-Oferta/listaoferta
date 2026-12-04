/**
 * Feed de produtos para ferramentas externas (ex.: apps/studio, criador de posts).
 * Formato estável e independente do banco: é o "contrato" da fonte ListaOferta.
 */
import { getCoupons } from "./catalog";
import { publicDb, serviceDb } from "./db";
import { parseSearchParams, searchProducts } from "./search";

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
  /** página do produto na loja (sem rastreio de afiliado), para conferir se ainda existe */
  storeUrl: string | null;
  /** categoria principal (slug), para as regras do automático */
  rootCategory: string | null;
}

interface Row {
  slug: string;
  title: string;
  image_url: string | null;
  attrs: Record<string, unknown> | null;
  brands: { name: string } | null;
  categories: { name: string } | null;
  root: { slug: string } | null;
  offers: {
    url: string | null;
    price: number;
    list_price: number | null;
    installments: string | null;
    shipping_price: number | null;
    in_stock: boolean;
    stores: { name: string; slug: string; logo_url: string | null; brand_color: string | null } | null;
  }[];
}

const SELECT = `slug, title, image_url, attrs, brands(name), categories!category_id(name), root:categories!root_category_id(slug),
  offers(url, price, list_price, installments, shipping_price, in_stock, stores(name, slug, logo_url, brand_color))`;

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
    storeUrl: best.url ?? null,
    rootCategory: r.root?.slug ?? null,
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

/** Regra do automático: nada de comida nem medicamento (categoria principal e título). */
const BLOCKED_ROOTS = new Set(["bebidas-alimentos", "saude"]);
const BLOCKED_TITLE = /(^|[^a-zà-ú])(comprimidos?|c[aá]psulas?|xarope|rem[eé]dio|medicamento|gen[eé]rico|pomada|col[ií]rio|suplementos?|whey|creatina|vitaminas?|alimentos?|chocolates?|biscoitos?|bebidas?|cervejas?|vinhos?|caf[eé] (em|gr[aã]os?|mo[ií]do|sol[uú]vel))([^a-zà-ú]|$)/i;
export const allowedForPost = (p: FeedProduct) => !(p.rootCategory && BLOCKED_ROOTS.has(p.rootCategory)) && !BLOCKED_TITLE.test(p.title);

/** Vitrines da home usadas como "destaques" no automático (campeões de venda e KaBuM). */
const HIGHLIGHT_KEYS = ["section:persona-ela-30", "section:persona-gamer", "section:persona-ela-50", "section:persona-ele-30-50", "section:ate-500", "section:kabum-ate-500", "section:tecnologia", "section:adidas"];

/** Filtro de lojas do automático (pelo slug da loja do melhor preço): só estas / nunca estas. */
export interface StoreFilter {
  stores?: string[];
  skipStores?: string[];
}
const storeOk = (p: FeedProduct, f: StoreFilter) => (!f.stores?.length || f.stores.includes(p.store.slug)) && !f.skipStores?.includes(p.store.slug);

/** Candidatos dos destaques da home (já curados); sem filtro de desconto. */
export async function feedHighlights(opts: { minPrice: number; exclude: string[]; limit: number } & StoreFilter, site: URL) {
  const db = publicDb();
  if (!db) return [];
  const { data } = await db.from("home_cache").select("key, data").in("key", HIGHLIGHT_KEYS);
  const slugs = [...new Set(((data ?? []) as { data: { slug: string; minPrice?: number }[] }[])
    .flatMap((r) => r.data ?? [])
    .filter((p) => p?.slug && !opts.exclude.includes(p.slug) && Number(p.minPrice ?? 0) >= opts.minPrice)
    .map((p) => p.slug))]
    .sort(() => Math.random() - 0.5);
  const out: FeedProduct[] = [];
  for (const slug of slugs.slice(0, opts.limit * (opts.stores?.length ? 10 : 4))) {
    if (out.length >= opts.limit) break;
    const p = await feedProduct(slug, site);
    if (p && p.image?.startsWith("https://") && allowedForPost(p) && storeOk(p, opts)) out.push(p);
  }
  return out;
}

/** Candidatos de lojas escolhidas (ex.: Friopeças): maiores descontos da loja, sorteados entre os 30 melhores. */
export async function feedStoreDeals(opts: { minDiscount: number; minPrice: number; exclude: string[]; limit: number; stores: string[] }, site: URL) {
  const db = serviceDb() ?? publicDb();
  if (!db || !opts.stores.length) return [];
  const { data: rows } = await db.from("stores").select("name").in("slug", opts.stores);
  const names = ((rows ?? []) as { name: string }[]).map((r) => r.name);
  if (!names.length) return [];
  const params = parseSearchParams(new URL("https://x/"));
  params.facets.stores = names;
  params.sort = "desconto";
  params.minPrice = opts.minPrice || undefined;
  const r = await searchProducts(params).catch(() => null);
  const pool = (r?.hits ?? [])
    .filter((h) => !opts.exclude.includes(h.slug) && (h.discountPct ?? 0) >= opts.minDiscount && (h.discountPct ?? 0) <= 80)
    .map((h) => h.slug)
    .sort(() => Math.random() - 0.5);
  const out: FeedProduct[] = [];
  for (const slug of pool.slice(0, opts.limit * 4)) {
    if (out.length >= opts.limit) break;
    const p = await feedProduct(slug, site);
    if (p && p.image?.startsWith("https://") && p.discountPct >= opts.minDiscount && allowedForPost(p) && storeOk(p, opts)) out.push(p);
  }
  return out;
}

/** Candidatos para post automático: bom desconto, com foto, preço mínimo. */
export async function feedDeals(opts: { minDiscount: number; minPrice: number; exclude: string[]; limit: number } & StoreFilter, site: URL) {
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
    if (p && p.image?.startsWith("https://") && p.discountPct >= opts.minDiscount && allowedForPost(p) && storeOk(p, opts)) out.push(p);
  }
  return out;
}
