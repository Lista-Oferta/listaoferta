/**
 * Adaptador Lomadee (API nova: https://docs.lomadee.com.br).
 *
 * - Auth: header `x-api-key` com chave do tipo *affiliate*
 *   (escopos: brands:read, campaigns:read, products:read).
 * - Lojas      → GET /affiliate/brands
 * - Produtos   → GET /affiliate/products   (preços em REAIS apesar da doc dizer centavos; EAN por variação)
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
import { decodeEntities, normalizeGtin, parseDiscount, slugify } from "./util";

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
  segment?: string;
}

interface LmdProductOption {
  id: string;
  ean?: string | null;
  name?: string;
  available?: boolean;
  images?: { url: string }[];
  pricing?: { listPrice?: number | string | null; price: number | string }[];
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

/**
 * Preço em REAIS. A documentação diz "centavos", mas a API real (nov/2026) devolve reais
 * com decimais (ex.: 2734.74 para um ar-condicionado). Aceita número ou string.
 */
const reais = (v: number | string | null | undefined) => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : v;
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
};

/** A API às vezes devolve o site sem protocolo ("www.loja.com"). */
const withProtocol = (site?: string) =>
  !site ? undefined : /^https?:\/\//i.test(site) ? site : `https://${site.replace(/^\/+/, "")}`;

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
            name: storeDisplayName(b.name, b.slug),
            slug: b.slug || slugify(b.name),
            logoUrl: b.logo,
            websiteUrl: withProtocol(b.site),
            segment: b.segment?.trim() || undefined,
          });
        }
        if (!res.pagination || page >= res.pagination.totalPages) break;
      }
      return stores;
    },

    async fetchOffers(params: FetchOffersParams) {
      const page = params.page ?? 1;
      const limit = Math.min(Math.max(params.pageSize ?? 100, 1), 100);
      // Sem total na resposta: página "cheia" (== limit) indica que pode haver mais.
      const res = await client.get<{ data: LmdProduct[] }>("/affiliate/products", {
        page,
        limit,
        search: params.keyword,
        organizationIds: params.networkStoreId,
      });

      const offers: NormalizedOffer[] = [];
      for (const p of res.data ?? []) {
        // Opções com o mesmo preço (tamanhos, cores) viram 1 oferta com a lista de opções;
        // preços diferentes (ex.: 128 GB x 256 GB) continuam separadas, pois são produtos diferentes.
        // O id é o da 1ª opção do grupo (o mesmo de antes), para não recriar a oferta.
        const options = p.options?.length ? p.options : [undefined];
        const multiple = (p.options?.length ?? 0) > 1;
        const byPrice = new Map<number, { opts: NonNullable<typeof options[number]>[]; first: typeof options[number] }>();
        for (const opt of options) {
          const price = reais(opt?.pricing?.[0]?.price);
          if (price === undefined) continue;
          if (opt && !(p.available && (opt.available ?? true))) continue; // opção esgotada não entra
          const g = byPrice.get(price) ?? { opts: [], first: opt };
          if (opt) g.opts.push(opt);
          byPrice.set(price, g);
        }
        if (!byPrice.size) {
          // tudo esgotado: avisa para apagar a oferta que já existe
          offers.push({
            network: "lomadee", networkStoreId: p.organizationId, externalId: options[0] ? `${p.id}:${options[0].id}` : p.id,
            title: p.name, url: p.url, affiliateUrl: deepLink(p.url), price: 0, inStock: false, raw: null,
          });
          continue;
        }
        for (const [price, g] of byPrice) {
          const opt = g.first;
          const listPrice = reais(opt?.pricing?.[0]?.listPrice ?? undefined);
          const names = g.opts.map((o) => o.name?.trim()).filter((n): n is string => !!n && !p.name.includes(n));
          const single = names.length <= 1;
          offers.push({
            network: "lomadee",
            networkStoreId: p.organizationId,
            externalId: opt ? `${p.id}:${opt.id}` : p.id,
            title: decodeEntities(multiple && single && names[0] && byPrice.size > 1 ? `${p.name} ${names[0]}` : p.name),
            description: p.description,
            gtin: normalizeGtin(opt?.ean),
            url: p.url,
            affiliateUrl: deepLink(p.url),
            imageUrl: opt?.images?.[0]?.url ?? p.images?.[0]?.url,
            price,
            listPrice: listPrice && listPrice > price ? listPrice : undefined,
            inStock: true,
            raw: null, // não guardamos o payload bruto (economiza CPU e espaço no banco)
            variants: single ? undefined : { opcao: [...new Set(names)].slice(0, 40) },
          });
        }
      }
      return { offers, hasMore: (res.data?.length ?? 0) >= limit };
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
            title: decodeEntities(c.name),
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

/**
 * Algumas lojas vêm com a razão social ("Dl Comercio E Industria De Produtos Eletronicos Lt").
 * Nesses casos usa o slug da marca ("xiaomi-brasil" → "Xiaomi Brasil").
 */
function storeDisplayName(name: string, slug?: string): string {
  const legal = /\b(com[eé]rcio|ind[uú]stria|ltda?|eireli|distribuidora|participa[cç][oõ]es)\b/i;
  if (!slug || !legal.test(name)) return name.trim();
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}
