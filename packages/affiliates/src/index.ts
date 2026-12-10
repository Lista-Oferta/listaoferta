/**
 * Contrato comum para todas as redes de afiliado.
 * Cada rede (Lomadee, Awin, Amazon...) implementa um AffiliateAdapter
 * e devolve dados já normalizados; o ingest não conhece detalhes da rede.
 */

export interface NormalizedStore {
  network: string;
  networkStoreId: string;
  name: string;
  slug: string;
  logoUrl?: string;
  websiteUrl?: string;
  /** Segmento/ramo informado pela rede (texto livre), usado como reserva na categorização. */
  segment?: string;
}

export interface NormalizedOffer {
  network: string;
  networkStoreId: string;
  externalId: string;
  title: string;
  description?: string;
  gtin?: string;
  brand?: string;
  categoryHint?: string;
  url: string;
  affiliateUrl: string;
  imageUrl?: string;
  price: number;
  listPrice?: number;
  installments?: { count: number; value: number; interest: boolean };
  shippingPrice?: number;
  inStock: boolean;
  raw: unknown;
  /** Variações da mesma página (guardamos só 1 oferta por modelo): {"cor": [...], "tamanho": [...], "opcao": [...]}. */
  variants?: Record<string, string[]>;
  /** Chave do modelo no feed (item_group_id/parent_product_id), usada para juntar as variações. */
  groupKey?: string;
}

export interface NormalizedCoupon {
  network: string;
  networkStoreId: string;
  externalId: string;
  code?: string;
  title: string;
  description?: string;
  discountType: "percent" | "fixed" | "free_shipping" | "other";
  discountValue?: number;
  minPurchase?: number;
  affiliateUrl: string;
  startsAt?: string;
  expiresAt?: string;
}

export interface FetchOffersParams {
  /** Limita a uma loja (id da loja na rede). */
  networkStoreId?: string;
  /** Termo de busca, se a rede suportar. */
  keyword?: string;
  page?: number;
  /** Itens por página (padrão da rede). */
  pageSize?: number;
}

export interface AffiliateAdapter {
  readonly network: string;
  /** false = produtos não vêm por páginas da API (ex.: Awin usa feeds); o Worker não enfileira páginas. */
  readonly offerPaging?: boolean;
  fetchStores(): Promise<NormalizedStore[]>;
  fetchOffers(params: FetchOffersParams): Promise<{ offers: NormalizedOffer[]; hasMore: boolean }>;
  fetchCoupons(): Promise<NormalizedCoupon[]>;
}

export { createLomadeeAdapter, type LomadeeConfig } from "./lomadee";
export {
  createAwinAdapter,
  fetchAwinFeedList,
  isJoinedFeed,
  streamAwinFeed,
  awinStoreName,
  type AwinConfig,
  type AwinFeed,
  type Gunzip,
} from "./awin";
export { createRakutenAdapter, rakutenStoreName, type RakutenConfig } from "./rakuten";
export { parseCsv, csvObjects } from "./csv";
export { decodeEntities, normalizeGtin, parseDiscount, slugify } from "./util";
export { VariantCollector, MIN_PRICE, ownBrand } from "./variants";
export { livePrice, type LivePrice } from "./live-price";
