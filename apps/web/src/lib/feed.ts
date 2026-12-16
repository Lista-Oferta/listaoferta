/**
 * Feed de produtos para ferramentas externas (ex.: apps/studio, criador de posts).
 * Formato estável e independente do banco: é o "contrato" da fonte ListaOferta.
 */
import { getCoupons } from "./catalog";
import { publicDb, serviceDb } from "./db";
import { parseSearchParams, searchProducts } from "./search";
import { modelKey } from "./blog-rules";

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
  /** melhor preço de cada loja (em estoque), do mais barato ao mais caro, até 5 (post "comparar lojas") */
  offers: { store: { name: string; slug: string; logo: string | null; color: string | null }; price: number }[];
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
    offers: offers
      .filter((o, i) => offers.findIndex((x) => x.stores!.slug === o.stores!.slug) === i)
      .slice(0, 5)
      .map((o) => ({ store: { name: o.stores!.name, slug: o.stores!.slug, logo: o.stores!.logo_url, color: o.stores!.brand_color }, price: Number(o.price) })),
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
const BLOCKED_ROOTS = new Set(["bebidas-alimentos", "vinhos-e-destilados", "saude"]);
const BLOCKED_TITLE = /(^|[^a-zà-ú])(comprimidos?|c[aá]psulas?|xarope|rem[eé]dio|medicamento|gen[eé]rico|pomada|col[ií]rio|suplementos?|whey|creatina|vitaminas?|alimentos?|chocolates?|biscoitos?|bebidas?|cervejas?|vinhos?|caf[eé] (em|gr[aã]os?|mo[ií]do|sol[uú]vel))([^a-zà-ú]|$)/i;
export const allowedForPost = (p: FeedProduct) => !(p.rootCategory && BLOCKED_ROOTS.has(p.rootCategory)) && !BLOCKED_TITLE.test(p.title);

/** Vitrines da home usadas como "destaques" no automático (campeões de venda e KaBuM). */
const HIGHLIGHT_KEYS = ["section:destaques-ia", "section:persona-ela-30", "section:persona-gamer", "section:persona-ela-50", "section:persona-ele-30-50", "section:ate-500", "section:kabum-ate-500", "section:tecnologia", "section:adidas", "section:marca-samsung", "section:marca-nike"];

/** Filtro de lojas do automático (pelo slug da loja do melhor preço): só estas / nunca estas. */
export interface StoreFilter {
  stores?: string[];
  skipStores?: string[];
  /** mínimo de lojas vendendo (post "comparar lojas") */
  minStores?: number;
}
/** Comparar lojas só vale a pena com diferença de preço: a mais cara pelo menos 5% acima da mais barata. */
const priceSpread = (p: FeedProduct) => (p.offers.length > 1 ? 1 - p.offers[0]!.price / p.offers.at(-1)!.price : 0);
const storeOk = (p: FeedProduct, f: StoreFilter) =>
  (!f.stores?.length || f.stores.includes(p.store.slug)) &&
  !f.skipStores?.includes(p.store.slug) &&
  p.offers.length >= (f.minStores ?? 1) &&
  ((f.minStores ?? 1) < 2 || priceSpread(p) >= 0.05);

/** Candidatos dos destaques da home (já curados); sem filtro de desconto. */
export async function feedHighlights(opts: { minPrice: number; exclude: string[]; limit: number } & StoreFilter, site: URL) {
  const db = publicDb();
  if (!db) return [];
  const { data } = await db.from("home_cache").select("key, data").in("key", HIGHLIGHT_KEYS);
  // filtro de loja ANTES de abrir os produtos: o cache das vitrines já traz as lojas de cada um (nomes)
  let names: string[] | null = null;
  if (opts.stores?.length) {
    const { data: rows } = await db.from("stores").select("name").in("slug", opts.stores);
    names = ((rows ?? []) as { name: string }[]).map((r) => r.name);
  }
  const slugs = [...new Set(((data ?? []) as { data: { slug: string; minPrice?: number; stores?: string[]; offerCount?: number }[] }[])
    .flatMap((r) => r.data ?? [])
    .filter((p) => p?.slug && !opts.exclude.includes(p.slug) && Number(p.minPrice ?? 0) >= opts.minPrice)
    .filter((p) => !names || (p.stores ?? []).some((s) => names!.includes(s)))
    .filter((p) => (opts.minStores ?? 1) < 2 || (p.stores ?? []).length >= 2 || Number(p.offerCount ?? 2) >= 2)
    .map((p) => p.slug))]
    .sort(() => Math.random() - 0.5);
  const out: FeedProduct[] = [];
  for (const slug of slugs.slice(0, opts.limit * (opts.stores?.length || (opts.minStores ?? 1) > 1 ? 10 : 4))) {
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
    .gte("offer_count", opts.minStores ?? 1)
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

const plainText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STOP = new Set(["com", "para", "sem", "de", "da", "do", "das", "dos", "e", "em", "kit", "novo", "nova", "original"]);
const typeWords = (t: string) => plainText(t.split(" - ")[0]!).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d/.test(w));

/**
 * Modelos parecidos para o post "comparar modelos": mesma categoria, preço entre 50% e 200% do produto,
 * mesmo tipo (1ª palavra do nome, ex.: "fritadeira", "headset"), outro modelo e, de preferência, outra marca.
 */
export async function feedSimilar(slug: string, n: number, site: URL) {
  const db = serviceDb() ?? publicDb();
  if (!db) return [];
  const { data: base } = await db.from("products").select("slug, title, category_id, min_price, brands(name)").eq("slug", slug).maybeSingle();
  const b = base as { slug: string; title: string; category_id: string | null; min_price: number; brands: { name: string } | null } | null;
  if (!b?.category_id) return [];
  const price = Number(b.min_price);
  const { data } = await db
    .from("products")
    .select("slug, title, brands(name)")
    .eq("category_id", b.category_id)
    .gt("offer_count", 0)
    .not("image_url", "is", null)
    .gte("min_price", price * 0.5)
    .lte("min_price", price * 2)
    .neq("slug", slug)
    .order("offer_count", { ascending: false })
    .limit(120);
  const bw = typeWords(b.title);
  const kind = bw[0];
  const rows = ((data ?? []) as unknown as { slug: string; title: string; brands: { name: string } | null }[])
    .map((r) => {
      const w = typeWords(r.title);
      return { ...r, score: (kind && w.includes(kind) ? 10 : 0) + w.slice(0, 4).filter((x) => bw.slice(0, 4).includes(x)).length };
    })
    .filter((r) => r.score >= 10)
    .sort((x, y) => y.score - x.score);
  // mesmo modelo = mesma chave sem voltagem, ou o mesmo código de modelo (ex.: BFR40PI)
  const codes = (t: string) => (t.match(/\b(?=[A-Za-z0-9-]*\d)(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9-]{4,}\b/g) ?? []).map((c) => c.toLowerCase()).filter((c) => !/^\d+(v|w|l|ml|gb|tb|mah|hz)$/.test(c));
  const keyOf = (t: string) => modelKey(t).replace(/\b(110|127|220|bivolt)\s*v?\b/g, " ").replace(/\s+/g, " ").trim();
  const seenCodes = new Set(codes(b.title));
  const seenModels = new Set([keyOf(b.title)]);
  const seenBrands = new Set([plainText(b.brands?.name ?? "")]);
  const out: FeedProduct[] = [];
  const tried = new Set<string>();
  // 1ª passada: só marcas novas; 2ª: qualquer marca (se faltar)
  for (const newBrandOnly of [true, false]) {
    for (const r of rows) {
      if (out.length >= n || tried.size >= 20) break;
      const mk = keyOf(r.title);
      const brand = plainText(r.brands?.name ?? "");
      if (codes(r.title).some((c) => seenCodes.has(c))) continue;
      if (tried.has(r.slug) || seenModels.has(mk) || (newBrandOnly && brand && seenBrands.has(brand))) continue;
      tried.add(r.slug);
      const p = await feedProduct(r.slug, site);
      if (!p || !p.image?.startsWith("https://") || !allowedForPost(p)) continue;
      seenModels.add(mk);
      for (const c of codes(r.title)) seenCodes.add(c);
      if (brand) seenBrands.add(brand);
      out.push(p);
    }
  }
  return out;
}

export interface FeedCoupon {
  store: { name: string; slug: string; logo: string | null; color: string | null };
  code: string | null;
  title: string;
  /** ex.: "10% OFF", "R$ 20 OFF", "Frete grátis" */
  discount: string | null;
  expiresAt: string | null;
}

/** Cupons ativos para o post semanal: os de maior nota, 1 por loja, com código primeiro. */
export async function feedCoupons(limit: number): Promise<FeedCoupon[]> {
  const db = serviceDb() ?? publicDb();
  if (!db) return [];
  const { data } = await db
    .from("coupons")
    .select("code, title, discount_type, discount_value, expires_at, stores!inner(name, slug, logo_url, brand_color)")
    .or(`expires_at.is.null,expires_at.gt.${new Date(Date.now() + 2 * 86400_000).toISOString()}`)
    .order("score", { ascending: false, nullsFirst: false })
    .limit(150);
  type R = { code: string | null; title: string; discount_type: string; discount_value: number | null; expires_at: string | null; stores: { name: string; slug: string; logo_url: string | null; brand_color: string | null } };
  const rows = (data ?? []) as unknown as R[];
  const brlInt = (v: number) => `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
  const out: FeedCoupon[] = [];
  for (const r of [...rows.filter((x) => x.code), ...rows.filter((x) => !x.code)]) {
    if (out.length >= limit) break;
    if (out.some((c) => c.store.slug === r.stores.slug)) continue;
    const v = Number(r.discount_value);
    out.push({
      store: { name: r.stores.name, slug: r.stores.slug, logo: r.stores.logo_url, color: r.stores.brand_color },
      code: r.code,
      title: r.title,
      discount: r.discount_type === "percent" && v ? `${Math.round(v)}% OFF` : r.discount_type === "fixed" && v ? `${brlInt(v)} OFF` : r.discount_type === "free_shipping" ? "Frete grátis" : null,
      expiresAt: r.expires_at,
    });
  }
  return out;
}
