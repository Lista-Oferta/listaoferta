/**
 * Adaptador Awin.
 *   - Lojas: programas aprovados (joined) no Brasil — API de publisher.
 *   - Cupons/promoções: API de promoções (POST /publisher/{id}/promotions).
 *   - Produtos: NÃO vêm pela API paginada. A Awin entrega feeds CSV compactados (grandes),
 *     processados fora do Worker (GitHub Actions, scripts/awin-feeds.ts) com os helpers abaixo.
 */
import type { AffiliateAdapter, NormalizedCoupon, NormalizedOffer, NormalizedStore } from "./index";
import { csvObjects } from "./csv";
import { decodeEntities, normalizeGtin, parseDiscount, slugify } from "./util";

export interface AwinConfig {
  /** Token pessoal da API (Conta → Credenciais da API). */
  apiToken: string;
  /** Contas (publisher) em ordem de prioridade: loja ou cupom presente em mais de uma fica com a primeira. */
  publisherIds: string[];
  /** Região dos programas (padrão BR). */
  region?: string;
  fetchImpl?: typeof fetch;
}

const API = "https://api.awin.com";
const NETWORK = "awin";

interface AwinProgramme {
  id: number;
  name: string;
  logoUrl?: string;
  displayUrl?: string;
  clickThroughUrl?: string;
  primarySector?: string;
  primaryRegion?: { countryCode?: string };
  status?: string;
}

interface AwinPromotion {
  promotionId: number;
  type: "promotion" | "voucher";
  advertiser: { id: number; name: string; joined: boolean };
  title: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  url?: string;
  urlTracking?: string;
  voucher?: { code: string | null };
}

/** "Samsung BR" → "Samsung" */
/** Nomes que a Awin manda em maiúsculas → como a marca escreve. */
const STORE_NAME_FIX: Record<string, string> = { "BELEZA NA WEB": "Beleza na Web" };
export const awinStoreName = (name: string) => {
  const n = name.replace(/\s+(BR|Brasil|Brazil)$/i, "").trim();
  return STORE_NAME_FIX[n.toUpperCase()] ?? n;
};

export function createAwinAdapter(config: AwinConfig): AffiliateAdapter {
  const f = config.fetchImpl ?? fetch;
  const region = config.region ?? "BR";
  const headers = { Authorization: `Bearer ${config.apiToken}`, "Content-Type": "application/json" };

  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const res = await f(`${API}${path}`, { ...init, headers });
      if (res.ok) return (await res.json()) as T;
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      throw new Error(`awin ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    }
  }

  return {
    network: NETWORK,
    offerPaging: false,

    async fetchStores(): Promise<NormalizedStore[]> {
      const byId = new Map<number, AwinProgramme>();
      for (const id of config.publisherIds) {
        const list = await call<AwinProgramme[]>(`/publishers/${id}/programmes?relationship=joined&countryCode=${region}`);
        for (const p of list) if (!byId.has(p.id)) byId.set(p.id, p);
      }
      return [...byId.values()]
        .filter((p) => !p.status || p.status === "Active")
        .map((p) => {
          const name = awinStoreName(p.name);
          return {
            network: NETWORK,
            networkStoreId: String(p.id),
            name,
            slug: slugify(name),
            logoUrl: p.logoUrl || undefined,
            websiteUrl: p.displayUrl || undefined,
            segment: p.primarySector || undefined,
          };
        });
    },

    async fetchOffers() {
      return { offers: [], hasMore: false }; // produtos chegam pelos feeds (fora do Worker)
    },

    async fetchCoupons(): Promise<NormalizedCoupon[]> {
      const out = new Map<string, NormalizedCoupon>();
      for (const publisherId of config.publisherIds) for (let page = 1; page <= 25; page++) {
        const res = await call<{ data: AwinPromotion[]; pagination: { total: number; pageSize: number } }>(
          `/publisher/${publisherId}/promotions`,
          {
            method: "POST",
            body: JSON.stringify({
              filters: { membership: "joined", regionCodes: [region], status: "active", type: "all" },
              pagination: { page, pageSize: 200 },
            }),
          },
        );
        for (const p of res.data ?? []) {
          const link = p.urlTracking || p.url;
          // o link leva a conta: o mesmo cupom em duas contas fica com o da prioritária
          if (!link || out.has(String(p.promotionId))) continue;
          out.set(String(p.promotionId), {
            network: NETWORK,
            networkStoreId: String(p.advertiser.id),
            externalId: String(p.promotionId),
            code: p.voucher?.code || undefined,
            title: decodeEntities(p.title),
            description: p.description || undefined,
            ...parseDiscount(`${p.title} ${p.description ?? ""}`),
            affiliateUrl: link,
            startsAt: p.startDate || undefined,
            expiresAt: p.endDate || undefined,
          });
        }
        if (!res.data?.length || page * 200 >= (res.pagination?.total ?? 0)) break;
      }
      return [...out.values()];
    },
  };
}

// ---------------------------------------------------------------------------
// Feeds de produtos
// ---------------------------------------------------------------------------

export interface AwinFeed {
  advertiserId: string;
  advertiserName: string;
  region: string;
  membership: string;
  format: string;
  feedId: string;
  products: number;
  url: string;
}

/** Lista de feeds disponíveis para o publisher (Ferramentas → Crie um Feed → Download da Lista de Feed). */
export async function fetchAwinFeedList(publisherId: string, feedKey: string, fetchImpl: typeof fetch = fetch) {
  const res = await fetchImpl(`https://ui.awin.com/productdata-darwin-download/publisher/${publisherId}/${feedKey}/1/feedList`);
  if (!res.ok) throw new Error(`awin feedList: HTTP ${res.status}`);
  const feeds: AwinFeed[] = [];
  for await (const r of csvObjects(textChunks(res.body!))) {
    feeds.push({
      advertiserId: r["Advertiser ID"] ?? "",
      advertiserName: r["Advertiser Name"] ?? "",
      region: r["Primary Region"] ?? "",
      membership: r["Membership Status"] ?? "",
      format: r["Datafeed Format"] ?? "",
      feedId: r["Feed ID"] ?? "",
      products: Number(r["No of products"] ?? 0),
      url: r["URL"] ?? "",
    });
  }
  return feeds;
}

/** Feed liberado para uso (programa aprovado). */
export const isJoinedFeed = (f: AwinFeed) => /^(joined|active)$/i.test(f.membership.trim());

export type Gunzip = (s: ReadableStream<Uint8Array>) => ReadableStream<Uint8Array>;

/** Descompactação padrão (Web Streams). Não aceita gzip com vários blocos: no Node, passe zlib.createGunzip. */
const webGunzip: Gunzip = (s) =>
  s.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>);

/** Baixa um feed (.csv.gz) e devolve as ofertas normalizadas em streaming. */
export async function* streamAwinFeed(
  feed: AwinFeed,
  opts: { fetchImpl?: typeof fetch; gunzip?: Gunzip } = {},
): AsyncGenerator<NormalizedOffer> {
  const res = await (opts.fetchImpl ?? fetch)(feed.url);
  if (!res.ok || !res.body) throw new Error(`awin feed ${feed.feedId}: HTTP ${res.status}`);
  const encoded = /gzip/i.test(res.headers.get("content-encoding") ?? ""); // fetch já descompactou
  const gz =
    !encoded && (/gzip/i.test(res.headers.get("content-type") ?? "") || /\.gz($|\?)|compression\/gzip/i.test(feed.url));
  const body = gz ? (opts.gunzip ?? webGunzip)(res.body) : res.body;
  for await (const row of csvObjects(textChunks(body))) {
    const o = "aw_deep_link" in row && "product_name" in row ? fromAwinRow(row) : fromGoogleRow(row);
    if (o) yield o;
  }
}

async function* textChunks(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.pipeThrough(new TextDecoderStream() as unknown as TransformStream<Uint8Array, string>).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    if (value) yield value;
  }
}

/** "1.234,56", "1234.56", "1234.56 BRL" → 1234.56 */
function money(v: string | undefined): number | undefined {
  if (!v) return undefined;
  let s = v.replace(/[^\d.,]/g, "");
  if (!s) return undefined;
  if (s.includes(",") && s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
}

const firstOf = (...v: (string | undefined)[]) => v.find((x) => x && x.trim())?.trim();

/** images*.productserve.com aceita outro tamanho (a assinatura não cobre w/h). */
const awinImage = (u: string | undefined) =>
  !u || /noimage/i.test(u) ? undefined // a Awin não tem a foto (ex.: Fast Shop): usa a da loja
  : /productserve\.com/.test(u) ? u.replace(/([?&])w=\d+/, "$1w=400").replace(/([?&])h=\d+/, "$1h=400") : u;
/** Foto da loja: https; nas lojas VTEX pede 400 px (/ids/123/ → /ids/123-400-400/). */
const storeImage = (u: string | undefined) => {
  if (!u || /noimage/i.test(u)) return undefined;
  const https = u.replace(/^http:\/\//, "https://");
  return /vteximg\.com\.br|vtexassets\.com/.test(https) ? https.replace(/\/ids\/(\d+)\//, "/ids/$1-400-400/") : https;
};

function finish(o: Omit<NormalizedOffer, "network" | "raw">): NormalizedOffer | null {
  if (!o.title || !o.affiliateUrl || !o.url || !o.externalId || !o.price) return null;
  if (o.listPrice && o.listPrice <= o.price) o.listPrice = undefined;
  return { ...o, network: NETWORK, raw: null, title: decodeEntities(o.title).slice(0, 300), description: o.description?.slice(0, 1000) };
}

/** Cor e tamanho da linha do feed (nomes de coluna variam entre os formatos Awin e Google). */
function variantsOf(r: Record<string, string>) {
  const pick = (...keys: string[]) => firstOf(...keys.map((k) => r[k]));
  const cor = pick("colour", "color", "Fashion:colour", "custom_colour", "cor");
  const tamanho = pick("Fashion:size", "size", "tamanho", "custom_size");
  const v: Record<string, string[]> = {};
  if (cor) v.cor = [cor];
  if (tamanho) v.tamanho = [tamanho];
  return Object.keys(v).length ? v : undefined;
}

/** Feed no formato Awin (colunas aw_deep_link, product_name, search_price...). */
function fromAwinRow(r: Record<string, string>): NormalizedOffer | null {
  const price = money(firstOf(r.search_price, r.store_price));
  const stock = (r.in_stock ?? "").trim();
  const stockStatus = (r.stock_status ?? "").toLowerCase();
  return finish({
    networkStoreId: (r.merchant_id ?? "").trim(),
    externalId: firstOf(r.merchant_product_id, r.aw_product_id) ?? "",
    title: firstOf(r.product_name) ?? "",
    description: firstOf(r.product_short_description, r.description),
    gtin: normalizeGtin(firstOf(r.ean, r.product_GTIN, r.upc)),
    brand: firstOf(r.brand_name),
    categoryHint: firstOf(r.merchant_product_category_path, r.merchant_category, r.category_name),
    url: firstOf(r.merchant_deep_link) ?? "",
    affiliateUrl: firstOf(r.aw_deep_link) ?? "",
    // Cópia da Awin (https e sem bloqueio de hotlink da loja), em 400 px; senão a foto da loja
    imageUrl: firstOf(awinImage(r.aw_image_url), storeImage(r.large_image), storeImage(r.merchant_image_url)),
    price: price ?? 0,
    listPrice: money(firstOf(r.rrp_price, r.product_price_old)),
    shippingPrice: money(r.delivery_cost),
    inStock: stock ? stock === "1" || stock.toLowerCase() === "yes" : !/out|esgot|indispon/.test(stockStatus),
    variants: variantsOf(r),
    groupKey: firstOf(r.parent_product_id, r.item_group_id),
  });
}

/** Feed no formato Google Shopping (colunas id, title, link, price, sale_price...). */
function fromGoogleRow(r: Record<string, string>): NormalizedOffer | null {
  const base = money(r.price);
  const sale = money(r.sale_price);
  const availability = (r.availability ?? "").toLowerCase();
  return finish({
    networkStoreId: (r.advertiser_id ?? "").trim(),
    externalId: firstOf(r.id) ?? "",
    title: firstOf(r.title) ?? "",
    description: firstOf(r.description),
    gtin: normalizeGtin(r.gtin),
    brand: firstOf(r.brand),
    categoryHint: firstOf(r.product_type, r.google_product_category),
    url: firstOf(r.link) ?? "",
    affiliateUrl: firstOf(r.aw_deep_link) ?? "",
    imageUrl: firstOf(r.image_link),
    price: (sale && base && sale < base ? sale : base) ?? 0,
    listPrice: sale && base && sale < base ? base : undefined,
    inStock: !availability || /in.?stock|em estoque|preorder|backorder/.test(availability),
    variants: variantsOf(r),
    groupKey: firstOf(r.item_group_id),
  });
}
