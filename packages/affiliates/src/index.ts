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
}

export interface NormalizedOffer {
  network: string;
  networkStoreId: string;
  externalId: string;
  title: string;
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
  /** Termo de busca ou id de categoria, conforme a rede suportar. */
  keyword?: string;
  categoryId?: string;
  page?: number;
}

export interface AffiliateAdapter {
  readonly network: string;
  fetchStores(): Promise<NormalizedStore[]>;
  fetchOffers(params: FetchOffersParams): Promise<{ offers: NormalizedOffer[]; hasMore: boolean }>;
  fetchCoupons(): Promise<NormalizedCoupon[]>;
}

export { createLomadeeAdapter } from "./lomadee";
