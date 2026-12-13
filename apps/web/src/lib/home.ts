/**
 * Curadoria da home (pré-calculada no banco por refresh_home_curation, a cada 30 min):
 *  - coupons:home      → melhores cupons, 1 por loja (nota: desconto real, compra mínima, peso da loja)
 *  - stores:featured   → lojas para a faixa "Cupons das suas lojas favoritas" (cor da marca + logo)
 *  - sections / section:<key> → vitrines editáveis em public.home_sections (Supabase → Table Editor)
 */
import type { ProductDoc } from "@listaoferta/search";
import { dedupeCoupons, type Coupon } from "./catalog";
import { publicDb } from "./db";

export interface FeaturedStore {
  name: string;
  slug: string;
  logo_url: string;
  color: string;
  /** transparent: logo vazado (vira branco/preto sobre a cor); white: logo com fundo branco; solid: logo já na cor */
  mode: "transparent" | "white" | "solid";
  coupons: number;
  best: Pick<Coupon, "discount_type" | "discount_value"> | null;
}
export interface HomeSection {
  key: string;
  title: string;
  subtitle?: string | null;
}

export async function readCache(keys: string[]) {
  const db = publicDb();
  if (!db) return new Map<string, unknown>();
  const { data, error } = await db.from("home_cache").select("key, data").in("key", keys);
  if (error) console.error("[home_cache]", error.message || error.code);
  return new Map((data ?? []).map((r: { key: string; data: unknown }) => [r.key, r.data]));
}

export async function getHomeCuration() {
  const partnerKey = `coupons:store:${PARTNER.slug}`;
  const base = await readCache(["coupons:home", "stores:featured", "sections", partnerKey, "hero"]);
  const sections = ((base.get("sections") as HomeSection[]) ?? []).filter(Boolean);
  return {
    coupons: (base.get("coupons:home") as Coupon[]) ?? [],
    partnerCoupons: (base.get(partnerKey) as Coupon[]) ?? [],
    /** vagas fixas do topo (public.home_hero → refresh_home_hero) */
    hero: (base.get("hero") as ProductDoc[]) ?? [],
    stores: (base.get("stores:featured") as FeaturedStore[]) ?? [],
    sections,
  };
}

let couponStoresCache: { at: number; data: string[] } | null = null;
/** Nomes das lojas com cupom ativo (selo "+ cupom" nos cards); cache de 10 min por isolate. */
export async function getCouponStores(): Promise<string[]> {
  if (couponStoresCache && Date.now() - couponStoresCache.at < 10 * 60_000) return couponStoresCache.data;
  const m = await readCache(["stores:coupon-names"]);
  const data = (m.get("stores:coupon-names") as string[]) ?? [];
  couponStoresCache = { at: Date.now(), data };
  return data;
}

/** Vitrine de cada marca: KaBuM! e adidas têm vitrines próprias (curadas); as demais, marca-{slug}. */
/** Chave da vitrine (sem "section:") de uma marca em destaque. */
export const brandSectionKey = (slug: string) => brandKey(slug).slice("section:".length);
const brandKey = (slug: string) => (slug === PARTNER.slug ? `section:${PARTNER.section}` : slug === "adidas" ? "section:adidas" : `section:marca-${slug}`);

/** Variedade de lojas: até `max` por loja primeiro, depois completa com o resto (mesma ordem). */
export function diversifyStores(list: ProductDoc[], max = 2): ProductDoc[] {
  const count = new Map<string, number>();
  const first: ProductDoc[] = [];
  const rest: ProductDoc[] = [];
  for (const p of list) {
    const k = p.stores?.length === 1 ? p.stores[0]! : `multi:${p.id}`;
    const n = count.get(k) ?? 0;
    (n < max ? first : rest).push(p);
    count.set(k, n + 1);
  }
  return [...first, ...rest];
}

/** Extras da home numa consulta só: vitrines por marca, produtos com cupom, lojas com cupom e vitrines sazonais (ex.: natal). */
export async function getHomeExtras(slugs: string[], seasonal: string[] = []) {
  const keys = [...new Set([...slugs.map(brandKey), "section:com-cupom", "stores:coupon-names", ...seasonal.map((k) => `section:${k}`)])];
  const m = await readCache(keys);
  return {
    brands: new Map(slugs.map((x) => [x, ((m.get(brandKey(x)) as ProductDoc[]) ?? [])])),
    withCoupon: diversifyStores((m.get("section:com-cupom") as ProductDoc[]) ?? []),
    couponStores: (m.get("stores:coupon-names") as string[]) ?? [],
    seasonal: new Map(seasonal.map((k) => [k, ((m.get(`section:${k}`) as ProductDoc[]) ?? [])])),
  };
}

/** Página /ofertas-com-cupom: produtos de lojas com cupom + os melhores cupons, numa consulta só. */
export async function getCouponDeals() {
  const m = await readCache(["section:com-cupom", "stores:coupon-names", "coupons:home"]);
  return {
    products: diversifyStores((m.get("section:com-cupom") as ProductDoc[]) ?? [], 3),
    couponStores: (m.get("stores:coupon-names") as string[]) ?? [],
    coupons: dedupeCoupons((m.get("coupons:home") as Coupon[]) ?? []),
  };
}

/** Vitrines ocultas por marca (marca-{slug}), numa consulta só. */
export async function getBrandSections(slugs: string[]): Promise<Map<string, ProductDoc[]>> {
  const m = await readCache(slugs.map(brandKey));
  return new Map(slugs.map((x) => [x, ((m.get(brandKey(x)) as ProductDoc[]) ?? [])]));
}

let trendingCache: { at: number; data: string[] } | null = null;
/** Buscas em alta (7 dias), cache de 10 min por isolate. */
export async function getTrending(): Promise<string[]> {
  if (trendingCache && Date.now() - trendingCache.at < 10 * 60_000) return trendingCache.data;
  const m = await readCache(["search:trending"]);
  const data = ((m.get("search:trending") as string[]) ?? []).slice(0, 8);
  trendingCache = { at: Date.now(), data };
  return data;
}

export async function getSection(key: string | null | undefined): Promise<ProductDoc[]> {
  if (!key) return [];
  if (key === PARTNER.section) {
    const m = await readCache(PARTNER_KEYS);
    return partnerFrom(m);
  }
  if (key === "destaques") {
    const m = await readCache(DESTAQUES_KEYS);
    return destaquesFrom(m);
  }
  const m = await readCache([`section:${key}`]);
  return ((m.get(`section:${key}`) as ProductDoc[]) ?? []).slice(0, 16);
}

/** Personas (vitrines ocultas em home_sections) que montam os "Destaques do dia". */
export const PERSONAS = ["persona-ela-30", "persona-gamer", "persona-ela-50", "persona-ele-30-50"] as const;

/** Chaves do home_cache usadas pelos "Destaques do dia" (para ler junto com outras numa consulta só). */
export const DESTAQUES_KEYS = ["section:destaques-ia", ...PERSONAS.map((p) => `section:${p}`)];

/**
 * Regra: "Destaques do dia" = 3 produtos de cada persona, intercalados (ela 30, gamer, ela 50+, ele 30–50).
 * 1º a escolha diária da IA (scripts/home-curate.ts → section:destaques-ia, já intercalada); sem ela, as vitrines persona-*.
 * Recebe o resultado de readCache (com DESTAQUES_KEYS). Usado pela home e pela API do app.
 */
export function destaquesFrom(m: Map<string, unknown>): ProductDoc[] {
  const ai = ((m.get("section:destaques-ia") as ProductDoc[]) ?? []).slice(0, 12);
  if (ai.length >= 8) return ai;
  const lists = PERSONAS.map((p) => ((m.get(`section:${p}`) as ProductDoc[]) ?? []).slice(0, 3));
  const out: ProductDoc[] = [];
  for (let i = 0; i < 3; i++) for (const l of lists) if (l[i] && !out.some((x) => x.id === l[i]!.id)) out.push(l[i]!);
  return out;
}

/** Loja parceira principal em tecnologia: prioridade na vitrine "Tecnologia em destaque" (boost_stores no banco) e 1º cupom da home. */
export const PARTNER = { slug: "kabum", name: "KaBuM!", section: "tecnologia", cheapSection: "kabum-ate-500" } as const;

/** Chaves do home_cache usadas pela vitrine "Ofertas KaBuM!". */
export const PARTNER_KEYS = [`section:${PARTNER.section}`, `section:${PARTNER.cheapSection}`];

/** Regra: "Ofertas KaBuM!" = 8 até R$ 500 + 8 acima, do mais barato ao mais caro. Recebe o resultado de readCache (PARTNER_KEYS). */
export function partnerFrom(m: Map<string, unknown>): ProductDoc[] {
  const cheap = ((m.get(`section:${PARTNER.cheapSection}`) as ProductDoc[]) ?? []).slice(0, 8);
  const rest = ((m.get(`section:${PARTNER.section}`) as ProductDoc[]) ?? []).filter((p) => !cheap.some((c) => c.id === p.id));
  return [...cheap, ...rest.slice(0, 16 - cheap.length)].sort((a, b) => Number(a.minPrice ?? 0) - Number(b.minPrice ?? 0));
}

/**
 * Regra dos cupons em destaque: até 2 da parceira (o de maior nota + o de menor valor, mais fácil de usar),
 * depois os demais (1 por loja), sem repetir.
 */
export function homeCoupons(general: Coupon[], partner: Coupon[], limit = 6): Coupon[] {
  const best = partner[0];
  const cheapest = partner
    .filter((c) => c !== best && c.discount_value != null && c.discount_type === best?.discount_type)
    .sort((a, b) => Number(a.discount_value) - Number(b.discount_value))[0]
    ?? partner.find((c) => c !== best);
  const picked = [best, cheapest].filter(Boolean) as Coupon[];
  const others = general.filter((c) => c.stores?.slug !== PARTNER.slug);
  return dedupeCoupons([...picked, ...others]).slice(0, limit);
}

/**
 * "Ofertas do momento" (topo da home): 1 caro (R$ 3.000+), 1 médio (R$ 1.000 a 3.000) e 1 barato (até R$ 1.000),
 * nessa ordem, sem repetir; se faltar uma faixa, completa com o que houver.
 */
export function pickHeroDeals(pool: ProductDoc[]): ProductDoc[] {
  const ok = pool.filter((p, i, a) => p.imageUrl && p.minPrice && a.findIndex((x) => x.id === p.id) === i);
  const tiers = [(v: number) => v >= 3000, (v: number) => v >= 1000 && v < 3000, (v: number) => v < 1000];
  const out: ProductDoc[] = [];
  for (const t of tiers) {
    const p = ok.find((x) => t(Number(x.minPrice)) && !out.includes(x));
    if (p) out.push(p);
  }
  for (const p of ok) if (out.length < 3 && !out.includes(p)) out.push(p);
  return out.slice(0, 3);
}

/** Texto do logo sobre a cor: claro ou escuro conforme a luminância do fundo. */
export function isLight(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!) > 0.45;
}

/** Guia de presentes (/blog/natal): ideias por persona, pré-calculadas por refresh_gift_guide (home_cache guide:{chave}). */
export interface GiftIdea {
  key: string;
  persona: "ele" | "ela" | "crianca" | "casa" | "pet" | "leitor";
  label: string;
  emoji: string;
  alcohol?: boolean;
  products: ProductDoc[];
}
export async function getGiftGuide(guide: string): Promise<GiftIdea[]> {
  const m = await readCache([`guide:${guide}`]);
  const data = m.get(`guide:${guide}`) as { ideas?: GiftIdea[] } | undefined;
  return (data?.ideas ?? []).filter((i) => i.products?.length);
}
