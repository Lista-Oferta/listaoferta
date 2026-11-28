/**
 * Adaptador Lomadee (API nova: https://docs.lomadee.com.br).
 *
 * - Auth: header `x-api-key` com chave do tipo *affiliate*
 *   (escopos: brands:read, campaigns:read, products:read).
 * - Lojas      → GET /affiliate/brands
 * - Produtos   → GET /affiliate/products   (preços em centavos, EAN por variação)
 * - Cupons     → GET /affiliate/campaigns?types=GenericCoupon,PersonalCoupon
 * - Link de afiliado → deep link montado localmente: https://lmdee.link/deep/{canal}?url=...
 * - Limite: 60 req / 60 s por chave+IP → o client espaça as chamadas e respeita Retry-After.
 */
import type {
  AffiliateAdapter,
  FetchOffersParams,
  NormalizedCoupon,
  NormalizedOffer,
  NormalizedStore,
} from "./index";
import { normalizeGtin, slugify } from "./util";

export interface LomadeeConfig {
  apiKey: string;
  /** Endereço (slug) ou UUID do canal aprovado na Lomadee, usado no deep link. */
  channel: string;
  baseUrl?: string;
  /** Intervalo mínimo entre requisições (ms). Padrão 1100 (≈54 req/min). */
  minIntervalMs?: number;
  /** Sub-id opcional para rastrear a origem do clique nos relatórios da Lomadee. */
  subId?: string;
}

// ---------- Tipos da API (somente os campos que usamos) ----------

interface LmdBrand {
  id: string;
  name: string;
  slug?: string;
  logo?: string;
  site?: string;
}

interface LmdProductOption {
  id: string;
  ean?: string | null;
  name?: string;
  available?: boolean;
  images?: { url: string }[];
  pricing?: { listPrice?: number | null; price: number }[];
}

interface LmdProduct {
  id: string;
  organizationId: string;
  available: boolean;
  name: string;
  description?: string;
  url: string;
  images?: { url: string }[];
  options?: LmdProductOption[];
}

interface LmdCampaign {
  id: string;
  name: string;
  type: "Offer" | "GenericCoupon" | "PersonalCoupon";
  description?: string | null;
  code?: string | null;
  url?: string | null;
  organizationId: string;
  period?: { startAt?: string | null; endAt?: string | null } | null;
  channels?: { shortUrls?: string[] }[];
}

// ---------- Client HTTP com throttle + retry ----------

class LomadeeClient {
  private lastCall = 0;
  constructor(private cfg: Required<Pick<LomadeeConfig, "apiKey" | "baseUrl" | "minIntervalMs">>) {}

  async get<T>(path: string, query: Record<string, string | number | boolean | undefined>): Promise<T> {
    const url = new URL(path, this.cfg.baseUrl);
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));

    for (let attempt = 0; attempt < 5; attempt++) {
      const wait = this.lastCall + this.cfg.minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      this.lastCall = Date.now();

      const res = await fetch(url, { headers: { "x-api-key": this.cfg.apiKey, accept: "application/json" } });
      if (res.ok) return (await res.json()) as T;

      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt);
        continue;
      }
      const body = await res.text();
      throw new Error(`Lomadee ${res.status} ${url.pathname}: ${body.slice(0, 300)}`);
    }
    throw new Error(`Lomadee: muitas tentativas em ${url.pathname}`);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cents = (v: number | null | undefined) => (typeof v === "number" ? Math.round(v) / 100 : undefined);

// ---------- Adaptador ----------

export function createLomadeeAdapter(config: LomadeeConfig): AffiliateAdapter {
  const client = new LomadeeClient({
    apiKey: config.apiKey,
    baseUrl: config.baseUrl ?? "https://api.lomadee.com.br",
    minIntervalMs: config.minIntervalMs ?? 1100,
  });

  const deepLink = (url: string) => {
    const u = new URL(`https://lmdee.link/deep/${encodeURIComponent(config.channel)}`);
    u.searchParams.set("url", url);
    if (config.subId) u.searchParams.set("mdasc", config.subId);
    return u.toString();
  };

  return {
    network: "lomadee",

    async fetchStores() {
      const stores: NormalizedStore[] = [];
      for (let page = 1; ; page++) {
        const res = await client.get<{ data: LmdBrand[]; pagination?: { totalPages: number } }>("/affiliate/brands", {
          page,
          limit: 20,
        });
        for (const b of res.data ?? []) {
          stores.push({
            network: "lomadee",
            networkStoreId: b.id,
            name: b.name,
            slug: b.slug || slugify(b.name),
            logoUrl: b.logo,
            websiteUrl: b.site,
          });
        }
        if (!res.pagination || page >= res.pagination.totalPages) break;
      }
      return stores;
    },

    async fetchOffers(params: FetchOffersParams) {
      const page = params.page ?? 1;
      const limit = 100;
      const res = await client.get<{ data: LmdProduct[]; count: number }>("/affiliate/products", {
        page,
        limit,
        search: params.keyword,
        organizationIds: params.networkStoreId,
      });

      const offers: NormalizedOffer[] = [];
      for (const p of res.data ?? []) {
        const options = p.options?.length ? p.options : [undefined];
        for (const opt of options) {
          const pricing = opt?.pricing?.[0];
          const price = cents(pricing?.price);
          if (price === undefined || price <= 0) continue;
          const listPrice = cents(pricing?.listPrice ?? undefined);
          const multiple = (p.options?.length ?? 0) > 1;
          offers.push({
            network: "lomadee",
            networkStoreId: p.organizationId,
            externalId: opt ? `${p.id}:${opt.id}` : p.id,
            title: multiple && opt?.name && !p.name.includes(opt.name) ? `${p.name} ${opt.name}` : p.name,
            description: p.description,
            gtin: normalizeGtin(opt?.ean),
            url: p.url,
            affiliateUrl: deepLink(p.url),
            imageUrl: opt?.images?.[0]?.url ?? p.images?.[0]?.url,
            price,
            listPrice: listPrice && listPrice > price ? listPrice : undefined,
            inStock: p.available && (opt?.available ?? true),
            raw: { product: { ...p, options: undefined, description: undefined }, option: opt },
          });
        }
      }
      return { offers, hasMore: page * limit < (res.count ?? 0) };
    },

    async fetchCoupons() {
      const coupons: NormalizedCoupon[] = [];
      for (let page = 1; ; page++) {
        const res = await client.get<{ data: LmdCampaign[]; meta?: { totalPages: number }; pagination?: { totalPages: number } }>(
          "/affiliate/campaigns",
          { page, limit: 20, types: "GenericCoupon,PersonalCoupon", status: "onTime" },
        );
        const list = Array.isArray(res.data) ? res.data : [];
        for (const c of list) {
          const shortUrl = c.channels?.flatMap((ch) => ch.shortUrls ?? [])[0];
          const affiliateUrl = shortUrl ?? (c.url ? deepLink(c.url) : undefined);
          if (!affiliateUrl) continue;
          coupons.push({
            network: "lomadee",
            networkStoreId: c.organizationId,
            externalId: c.id,
            code: c.code ?? undefined,
            title: c.name,
            description: c.description ?? undefined,
            ...parseDiscount(`${c.name} ${c.description ?? ""}`),
            affiliateUrl,
            startsAt: c.period?.startAt ?? undefined,
            expiresAt: c.period?.endAt ?? undefined,
          });
        }
        const totalPages = res.meta?.totalPages ?? res.pagination?.totalPages ?? 1;
        if (page >= totalPages || list.length === 0) break;
      }
      return coupons;
    },
  };
}

/** Extrai o tipo de desconto do texto do cupom ("10% OFF", "R$ 50 de desconto", "frete grátis"). */
function parseDiscount(text: string): Pick<NormalizedCoupon, "discountType" | "discountValue"> {
  const pct = text.match(/(\d{1,2})\s*%/);
  if (pct) return { discountType: "percent", discountValue: Number(pct[1]) };
  const brl = text.match(/R\$\s*(\d+(?:[.,]\d{2})?)/i);
  if (brl) return { discountType: "fixed", discountValue: Number(brl[1]!.replace(",", ".")) };
  if (/frete\s+gr[aá]tis/i.test(text)) return { discountType: "free_shipping" };
  return { discountType: "other" };
}
