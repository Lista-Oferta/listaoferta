/**
 * Adaptador Rakuten Advertising (rede Brasil = network 8).
 *   - Token: POST /token com Basic(client_id:client_secret) como Bearer e scope = account id (vale 1h).
 *   - Lojas: parcerias ativas (/v1/partnerships) + dados do anunciante (/v2/advertisers).
 *   - Produtos: Product Search API por loja (mid), paginado (até 5.000 por loja) — XML.
 *   - Cupons: Coupon Feed API (XML, até 500 por página).
 * Docs: https://developers.rakutenadvertising.com/guides/
 */
import type { AffiliateAdapter, NormalizedCoupon, NormalizedOffer, NormalizedStore } from "./index";
import { decodeEntities, normalizeGtin, parseDiscount, slugify } from "./util";

export interface RakutenConfig {
  clientId: string;
  clientSecret: string;
  /** Account ID (SID) do publisher — usado como scope do token */
  accountId: string;
  /** Rede (8 = Brasil) */
  network?: number;
  fetchImpl?: typeof fetch;
}

const API = "https://api.linksynergy.com";
const NETWORK = "rakuten";

/** "Natura BR" → "Natura"; "Netshoes WL" → "Netshoes" */
export const rakutenStoreName = (name: string) => name.replace(/\s+(BR|Brasil|Brazil|WL)$/i, "").trim();

// ---------- XML mínimo (sem dependências; o Worker tem pouca CPU) ----------
const unCdata = (s: string) => s.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, "$1");
function tag(xml: string, name: string): string | undefined {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  return m ? decodeEntities(unCdata(m[1]!.trim())) : undefined;
}
function blocks(xml: string, name: string): string[] {
  return xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>[\\s\\S]*?</${name}>`, "gi")) ?? [];
}
const num = (v?: string) => {
  const n = Number((v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
};
/** Hash curto e estável (ids de cupom não vêm na API) */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function createRakutenAdapter(config: RakutenConfig): AffiliateAdapter {
  const f = config.fetchImpl ?? fetch;
  const network = config.network ?? 8;
  let token: { value: string; until: number } | null = null;

  async function accessToken() {
    if (token && Date.now() < token.until) return token.value;
    const basic = btoa(`${config.clientId}:${config.clientSecret}`);
    const res = await f(`${API}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: `scope=${encodeURIComponent(config.accountId)}`,
    });
    if (!res.ok) throw new Error(`rakuten token: HTTP ${res.status}`);
    const j = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
    return token.value;
  }

  async function call(path: string, accept = "application/json"): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      const res = await f(`${API}${path}`, { headers: { Authorization: `Bearer ${await accessToken()}`, Accept: accept } });
      if (res.ok) return res.text();
      if (res.status === 401 && attempt === 1) {
        token = null;
        continue;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await new Promise((r) => setTimeout(r, 3000 * attempt));
        continue;
      }
      throw new Error(`rakuten ${path.split("?")[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    }
  }
  // A API às vezes responde JSON com aspas simples
  const json = <T>(txt: string): T => {
    try {
      return JSON.parse(txt) as T;
    } catch {
      return JSON.parse(txt.replace(/'/g, '"')) as T;
    }
  };

  return {
    network: NETWORK,

    async fetchStores(): Promise<NormalizedStore[]> {
      const active = new Set<number>();
      for (let page = 1; page <= 20; page++) {
        const j = json<{ partnerships?: { advertiser: { id: number }; status: string }[] }>(
          await call(`/v1/partnerships?partner_status=active&network=${network}&limit=200&page=${page}`),
        );
        const list = j.partnerships ?? [];
        for (const p of list) if (p.status === "active") active.add(p.advertiser.id);
        if (list.length < 200) break;
      }
      if (!active.size) return [];

      const out: NormalizedStore[] = [];
      for (let page = 1; page <= 20; page++) {
        const j = json<{ advertisers?: { id: number; name: string; url?: string; logo_url?: string; features?: { product_feed?: boolean } }[] }>(
          await call(`/v2/advertisers?network=${network}&limit=200&page=${page}`),
        );
        const list = j.advertisers ?? [];
        for (const a of list) {
          if (!active.has(a.id)) continue;
          const name = rakutenStoreName(a.name);
          out.push({
            network: NETWORK,
            networkStoreId: String(a.id),
            name,
            slug: slugify(name),
            logoUrl: a.logo_url || undefined,
            websiteUrl: a.url || undefined,
          });
        }
        if (list.length < 200) break;
      }
      return out;
    },

    async fetchOffers({ networkStoreId, page = 1, pageSize = 50 }) {
      if (!networkStoreId) return { offers: [], hasMore: false };
      let xml: string;
      try {
        xml = await call(`/productsearch/1.0?mid=${networkStoreId}&max=${Math.min(pageSize, 100)}&pagenumber=${page}`, "application/xml");
      } catch (e) {
        // Página além do total responde erro: trata como fim
        if (page > 1) return { offers: [], hasMore: false };
        throw e;
      }
      const totalPages = Number(tag(xml, "TotalPages") ?? 0);
      const offers: NormalizedOffer[] = [];
      for (const it of blocks(xml, "item")) {
        const link = tag(it, "linkurl") ?? "";
        const sale = num(tag(it, "saleprice"));
        const base = num(tag(it, "price"));
        const price = sale && (!base || sale <= base) ? sale : base;
        if (!link || !price) continue;
        const murl = /[?&]murl=([^&]+)/.exec(link)?.[1];
        const cat = it.match(/<category>[\s\S]*?<\/category>/i)?.[0] ?? "";
        offers.push({
          network: NETWORK,
          networkStoreId: tag(it, "mid") ?? networkStoreId,
          externalId: tag(it, "sku") || tag(it, "linkid") || hash(link),
          title: (tag(it, "productname") ?? "").slice(0, 300),
          description: tag(it, "short")?.slice(0, 1000),
          gtin: normalizeGtin(tag(it, "upccode")),
          categoryHint: [tag(cat, "primary"), tag(cat, "secondary")?.replace(/~~/g, " > ")].filter(Boolean).join(" > ") || undefined,
          url: murl ? decodeURIComponent(murl) : link,
          affiliateUrl: link,
          imageUrl: tag(it, "imageurl"),
          price,
          listPrice: base && price < base ? base : undefined,
          inStock: true,
          raw: null,
        });
      }
      return { offers: offers.filter((o) => o.title), hasMore: page < totalPages && page < 50 };
    },

    async fetchCoupons(): Promise<NormalizedCoupon[]> {
      const out: NormalizedCoupon[] = [];
      for (let page = 1; page <= 10; page++) {
        const xml = await call(`/coupon/1.0?network=${network}&resultsperpage=500&pagenumber=${page}`, "application/xml");
        for (const l of blocks(xml, "link")) {
          const click = tag(l, "clickurl");
          const mid = tag(l, "advertiserid");
          const desc = tag(l, "offerdescription") ?? "";
          if (!click || !mid || !desc) continue;
          const code = tag(l, "couponcode") || undefined;
          out.push({
            network: NETWORK,
            networkStoreId: mid,
            externalId: hash(`${mid}|${click}|${desc}`),
            code,
            title: desc.slice(0, 300),
            description: tag(l, "couponrestriction") || undefined,
            ...parseDiscount(desc),
            affiliateUrl: click,
            startsAt: tag(l, "offerstartdate") || undefined,
            expiresAt: tag(l, "offerenddate") || undefined,
          });
        }
        const pages = Number(tag(xml, "TotalPages") ?? 1);
        if (page >= pages) break;
      }
      return out;
    },
  };
}
