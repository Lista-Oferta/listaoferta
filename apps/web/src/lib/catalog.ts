import { publicDb } from "./db";

export interface Category {
  id: number;
  parent_id: number | null;
  slug: string;
  /** "moda" ou "moda/vestidos-macacoes" — a URL da categoria é /{path} */
  path: string;
  name: string;
  image_url: string | null;
  description: string | null;
  sort_order: number;
  products: number;
}

export interface Coupon {
  id: string;
  code: string | null;
  title: string;
  description: string | null;
  discount_type: "percent" | "fixed" | "free_shipping" | "other";
  discount_value: number | null;
  expires_at: string | null;
  stores: { name: string; slug: string; logo_url: string | null; website_url: string | null } | null;
}

// Cache curto por isolate: o menu de categorias aparece em toda página.
let catCache: { at: number; data: Category[] } | null = null;

/** Categorias com contagem de produtos disponíveis (ordenadas para o menu). */
export async function getCategories(): Promise<Category[]> {
  if (catCache && Date.now() - catCache.at < 5 * 60_000) return catCache.data;
  const db = publicDb();
  if (!db) return [];
  const { data, error } = await db.rpc("category_counts" as never);
  if (error) {
    console.error("[categories]", error.message || error.code);
    return catCache?.data ?? [];
  }
  const list = (data ?? []) as unknown as Category[];
  if (list.length) catCache = { at: Date.now(), data: list };
  return list;
}

/** Mínimo de produtos para a categoria aparecer no menu e no carrossel (a página continua acessível). */
export const MIN_CATEGORY_PRODUCTS = 30;

/** Mínimo de produtos para a subcategoria aparecer no menu e nos chips. */
export const MIN_SUBCATEGORY_PRODUCTS = 5;

export interface CategoryNode extends Category {
  children: Category[];
}

/** Principais com as subcategorias (só as que têm produtos suficientes). */
export async function getCategoryTree(): Promise<CategoryNode[]> {
  const all = await getCategories();
  return all
    .filter((c) => c.parent_id === null)
    .map((p) => ({
      ...p,
      children: all.filter((c) => c.parent_id === p.id && c.products >= MIN_SUBCATEGORY_PRODUCTS).sort((a, b) => b.products - a.products),
    }));
}

/** Principais exibidas na navegação (com subcategorias). */
export async function getMenuCategories(): Promise<CategoryNode[]> {
  return (await getCategoryTree()).filter((c) => c.products >= MIN_CATEGORY_PRODUCTS);
}

export const categoryUrl = (c: Pick<Category, "path">) => `/${c.path}`;

export async function getCategory(slug: string) {
  return (await getCategories()).find((c) => c.slug === slug) ?? null;
}

/** Resolve /{principal} ou /{principal}/{sub}. */
export async function getCategoryByPath(path: string) {
  const all = await getCategories();
  const cat = all.find((c) => c.path === path) ?? null;
  if (!cat) return null;
  const parent = cat.parent_id ? all.find((c) => c.id === cat.parent_id) ?? null : null;
  const root = parent ?? cat;
  const children = all.filter((c) => c.parent_id === root.id && c.products >= MIN_SUBCATEGORY_PRODUCTS).sort((a, b) => b.products - a.products);
  return { cat, parent, root, children };
}

/**
 * Cupons válidos. Ordena por maior desconto percentual/fixo primeiro, depois pelos que vencem antes.
 */
export async function getCoupons(opts: { limit?: number; storeSlug?: string } = {}): Promise<Coupon[]> {
  const db = publicDb();
  if (!db) return [];
  let q = db
    .from("coupons")
    .select("id, code, title, description, discount_type, discount_value, expires_at, stores!inner(name, slug, logo_url, website_url)")
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("score", { ascending: false, nullsFirst: false })
    .order("expires_at", { ascending: true, nullsFirst: false })
    .limit(opts.limit ?? 60);
  if (opts.storeSlug) q = q.eq("stores.slug", opts.storeSlug);
  const { data, error } = await q;
  if (error) {
    console.error("[coupons]", error.message || error.code);
    return [];
  }
  // Ordem pela nota de qualidade (coupons.score: desconto real, compra mínima, peso da loja)
  return dedupeCoupons((data ?? []) as unknown as Coupon[]);
}

/** Regra: não repetir cupons (mesma loja + mesmo código, ou mesmo título quando não há código). */
export function dedupeCoupons<T extends Pick<Coupon, "code" | "title" | "stores">>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((c) => {
    const k = `${c.stores?.slug ?? ""}|${(c.code ?? c.title).trim().toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function couponBadge(c: Pick<Coupon, "discount_type" | "discount_value">): string {
  const v = c.discount_value;
  switch (c.discount_type) {
    case "percent":
      return v ? `${Math.round(v)}% OFF` : "Desconto";
    case "fixed":
      return v ? `R$ ${Math.round(v)} OFF` : "Desconto";
    case "free_shipping":
      return "Frete grátis";
    default:
      return "Cupom";
  }
}

/** Contagens para a home (lojas, cupons, produtos). */
export async function getStats() {
  const db = publicDb();
  if (!db) return null;
  const count = async (table: string, filter?: (q: any) => any) => {
    let q = db.from(table as never).select("id", { count: "estimated", head: true });
    if (filter) q = filter(q);
    const { count: n } = await q;
    return n ?? 0;
  };
  const [stores, coupons, products] = await Promise.all([
    count("stores"),
    count("coupons", (q) => q.or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)),
    // Total pré-calculado (contar a tabela de produtos é lento e falha com o banco ocupado)
    db.from("home_cache").select("data").eq("key", "facets:all").maybeSingle()
      .then(({ data }) => Number((data as { data?: { total?: number } } | null)?.data?.total ?? 0)),
  ]);
  return { stores, coupons, products };
}

export async function getFeaturedStores(limit = 12) {
  const db = publicDb();
  if (!db) return [];
  const { data } = await db
    .from("stores")
    .select("name, slug, logo_url, brand_color")
    .not("logo_url", "is", null)
    .eq("has_products", true) // regra: só lojas com produtos cadastrados
    .order("name")
    .limit(limit);
  return (data ?? []) as { name: string; slug: string; logo_url: string; brand_color: string | null }[];
}
