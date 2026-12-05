import { publicDb } from "./db";

/** Código de afiliado do Amazon Associados (vai em todo link de saída). */
export const AMAZON_TAG = "listaofert059-20";

export interface AmazonPick {
  asin: string;
  url: string;
  title: string;
  image: string | null;
}

export const ASIN = /^[A-Z0-9]{10}$/;

/** Link do produto com o nosso código de afiliado. */
export const amazonUrl = (asin: string) => `https://www.amazon.com.br/dp/${asin}?tag=${AMAZON_TAG}&linkCode=ll1`;

/** Foto pública da Amazon pelo ASIN (nem todo produto tem; sem foto cadastrada, usa esta). */
export const amazonImage = (asin: string) => `https://m.media-amazon.com/images/P/${asin}.01._SCLZZZZZZZ_SX500_.jpg`;

/** Acha o ASIN num link da Amazon (/dp/, /gp/product/, /gp/aw/d/ ou ?asin=). */
export function asinFrom(url: string): string | null {
  const m = url.match(/\/(?:dp|gp\/product|gp\/aw\/d|exec\/obidos\/asin)\/([A-Z0-9]{10})(?=[/?#]|$)/i) ?? url.match(/[?&]asin=([A-Z0-9]{10})/i);
  return m ? m[1]!.toUpperCase() : null;
}

/** Vitrine da home: os mais recentes primeiro (posição manual na frente). Falha em silêncio. */
export async function getAmazonPicks(limit = 12): Promise<AmazonPick[]> {
  const db = publicDb();
  if (!db) return [];
  const { data } = await db
    .from("amazon_picks" as never)
    .select("asin, url, title, image")
    .order("position", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as AmazonPick[]).map((p) => ({ ...p, image: p.image || amazonImage(p.asin) }));
}
