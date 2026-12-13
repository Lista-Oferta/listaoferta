/**
 * API do app de celular (/api/app/*): transforma os dados do site no formato do app.
 * O contrato (tipos e rotas) está no repositório do app, em docs/api-app.md e src/api/types.ts.
 *
 * Regras (ver CLAUDE.md, "Cuidados"):
 * - o app nunca fala com o Supabase: só com estas rotas, que usam o Worker e as chaves dele;
 * - leitura pelo home_cache sempre que der, com poucas consultas por resposta;
 * - rotas públicas com s-maxage (o middleware guarda no cache de borda) e limite por IP;
 * - catálogo enxuto no app: cada lista tem um teto de produtos (LIMITS).
 */
import type { ProductDoc } from "@listaoferta/search";
import logoManifest from "../data/logos.json";
import { couponBadge, type Coupon as SiteCoupon } from "./catalog";
import { publicDb } from "./db";
import { OFFICIAL_STORES } from "./menu";

export const SITE = "https://www.listaoferta.com.br";

/** Quantos produtos o app recebe em cada lista (app leve, resposta pequena). */
export const LIMITS = {
  hero: 3,
  destaques: 20,
  section: 16,
  withCoupon: 10,
  coupons: 8,
  stores: 12,
  categories: 16,
  search: 30, // /api/app/busca (antiga); a nova é /api/app/produtos, 24 por página
  couponsPage: 40,
  game: 40,
} as const;

// ---------- Tipos do app (iguais a src/api/types.ts do app) ----------

export interface AppOffer {
  id: string;
  slug: string;
  title: string;
  image: string;
  price: number;
  oldPrice: number | null;
  store: string;
  storeCount: number;
  official: boolean;
  goUrl: string;
  hasCoupon: boolean;
  category?: string;
}

export interface AppCoupon {
  id: string;
  store: string;
  storeSlug?: string;
  title: string;
  code: string | null;
  badge: string;
  goUrl: string;
  expiresAt: string | null;
}

export interface AppStore {
  slug: string;
  name: string;
  logo: string;
  couponCount: number;
}

// ---------- Respostas ----------

/**
 * Onde a versão web do app pode usar as rotas de conta (login): o app em desenvolvimento (npm start → w)
 * e o link de teste na Cloudflare (listaoferta-app, `npm run deploy:web` no repositório do app).
 * O app de celular não manda Origin.
 */
const APP_ORIGIN = /^(http:\/\/(localhost|127\.0\.0\.1)(:\d{2,5})?|https:\/\/listaoferta-app\.listaoferta-web\.workers\.dev)$/;

function corsHeaders(request: Request, isPublic: boolean): Record<string, string> {
  // Dados públicos: qualquer origem (sem cookies). Rotas de conta: só a versão web do app (APP_ORIGIN).
  if (isPublic) return { "Access-Control-Allow-Origin": "*" };
  const origin = request.headers.get("origin");
  return origin && APP_ORIGIN.test(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : { Vary: "Origin" };
}

/** Resposta pública com cache de borda (s-maxage) e de aparelho (max-age). */
export function publicJson(request: Request, body: unknown, sMaxAge: number) {
  return Response.json(body, {
    headers: { "Cache-Control": `public, max-age=60, s-maxage=${sMaxAge}`, ...corsHeaders(request, true) },
  });
}

/** Resposta das rotas de conta: nunca em cache. */
export function privateJson(request: Request, body: unknown, status = 200) {
  const headers = { "Cache-Control": "no-store", ...corsHeaders(request, false) };
  return status === 204 ? new Response(null, { status, headers }) : Response.json(body, { status, headers });
}

/** Erro com mensagem pronta para a tela do app ({ error: "..." }). */
export function appError(request: Request, error: string, status: number, isPublic = false) {
  const headers: Record<string, string> = { "Cache-Control": "no-store", ...corsHeaders(request, isPublic) };
  if (status === 429) headers["Retry-After"] = "60";
  return Response.json({ error }, { status, headers });
}

/** Pré-requisição do navegador (só acontece na versão web do app). */
export function preflight(request: Request) {
  const origin = request.headers.get("origin") ?? "";
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": APP_ORIGIN.test(origin) ? origin : "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "content-type, authorization",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    },
  });
}

// ---------- Produtos ----------

interface BestOffer {
  id: string;
  product_id: string;
  price: number;
  list_price: number | null;
  stores: { name: string } | null;
}

/**
 * A melhor oferta (menor preço, em estoque) de cada produto, numa consulta só.
 * O home_cache não guarda o id da oferta, e o link de saída do app é /go/o/{offers.id}.
 */
async function bestOffers(productIds: string[]): Promise<Map<string, BestOffer>> {
  const out = new Map<string, BestOffer>();
  const ids = [...new Set(productIds)].filter(Boolean);
  const db = publicDb();
  if (!db || !ids.length) return out;
  const { data, error } = await db
    .from("offers")
    .select("id, product_id, price, list_price, stores(name)")
    .in("product_id", ids)
    .eq("in_stock", true)
    .order("price", { ascending: true });
  if (error) {
    console.error("[app-api] ofertas", error.message || error.code);
    return out;
  }
  for (const o of (data ?? []) as unknown as BestOffer[]) if (!out.has(o.product_id)) out.set(o.product_id, o);
  return out;
}

function toOffer(p: ProductDoc, best: BestOffer | undefined, couponStores: Set<string>): AppOffer | null {
  if (!best || !p.imageUrl || !p.slug) return null;
  const price = Number(best.price);
  const list = best.list_price != null && Number(best.list_price) > price ? Number(best.list_price) : null;
  const stores = [...new Set(p.stores ?? [])];
  return {
    id: best.id,
    slug: p.slug,
    title: p.title,
    image: p.imageUrl,
    price,
    oldPrice: list,
    store: best.stores?.name ?? stores[0] ?? "",
    storeCount: Math.max(1, stores.length),
    // mesmas regras do ProductCard.astro
    official: stores.length === 1 && OFFICIAL_STORES.has(stores[0]!),
    hasCoupon: stores.some((s) => couponStores.has(s)),
    goUrl: `${SITE}/go/o/${best.id}`,
    category: p.category,
  };
}

/** Converte várias listas de produtos de uma vez (uma consulta de ofertas para todas). */
export async function toOfferLists(lists: ProductDoc[][], couponStores: string[]): Promise<AppOffer[][]> {
  const best = await bestOffers(lists.flat().map((p) => p.id));
  const coupons = new Set(couponStores);
  return lists.map((list) => list.map((p) => toOffer(p, best.get(p.id), coupons)).filter((o): o is AppOffer => !!o));
}

// ---------- Cupons e lojas ----------

export function toCoupon(c: SiteCoupon): AppCoupon {
  return {
    id: c.id,
    store: c.stores?.name ?? "",
    storeSlug: c.stores?.slug,
    title: c.title,
    code: c.code,
    badge: couponBadge(c),
    goUrl: `${SITE}/go/c/${c.id}`,
    expiresAt: c.expires_at,
  };
}

const LOGOS = logoManifest as Record<string, unknown>;

/** Logo pré-ajustado do site (/logos/{slug}.webp, scripts/logos.mjs); sem ele, o logo original da loja. */
export function storeLogo(slug: string, fallback: string | null | undefined): string {
  return slug in LOGOS ? `${SITE}/logos/${slug}.webp` : (fallback ?? "");
}
