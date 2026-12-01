/**
 * Curadoria da home (pré-calculada no banco por refresh_home_curation, a cada 30 min):
 *  - coupons:home      → melhores cupons, 1 por loja (nota: desconto real, compra mínima, peso da loja)
 *  - stores:featured   → lojas para a faixa "Cupons das suas lojas favoritas" (cor da marca + logo)
 *  - sections / section:<key> → vitrines editáveis em public.home_sections (Supabase → Table Editor)
 */
import type { ProductDoc } from "@listaoferta/search";
import type { Coupon } from "./catalog";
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

async function readCache(keys: string[]) {
  const db = publicDb();
  if (!db) return new Map<string, unknown>();
  const { data, error } = await db.from("home_cache").select("key, data").in("key", keys);
  if (error) console.error("[home_cache]", error.message || error.code);
  return new Map((data ?? []).map((r: { key: string; data: unknown }) => [r.key, r.data]));
}

export async function getHomeCuration() {
  const base = await readCache(["coupons:home", "stores:featured", "sections"]);
  const sections = ((base.get("sections") as HomeSection[]) ?? []).filter(Boolean);
  return {
    coupons: (base.get("coupons:home") as Coupon[]) ?? [],
    stores: (base.get("stores:featured") as FeaturedStore[]) ?? [],
    sections,
  };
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
  const m = await readCache([`section:${key}`]);
  return ((m.get(`section:${key}`) as ProductDoc[]) ?? []).slice(0, 16);
}

/** Loja parceira principal em tecnologia: prioridade na vitrine "Tecnologia em destaque" (boost_stores no banco) e 1º cupom da home. */
export const PARTNER = { slug: "kabum", name: "KaBuM!" } as const;

/** Texto do logo sobre a cor: claro ou escuro conforme a luminância do fundo. */
export function isLight(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return false;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r!) + 0.7152 * lin(g!) + 0.0722 * lin(b!) > 0.45;
}
