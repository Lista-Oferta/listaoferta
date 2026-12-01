/** Cópia de packages/affiliates/src/live-price.ts (o Studio é independente do monorepo). */
/**
 * Preço atual direto na loja (para corrigir o atraso dos feeds de afiliados).
 *  1. Lojas VTEX (URL do produto termina em /p): API pública de catálogo, leve e exata
 *     GET {loja}/api/catalog_system/pub/products/search/{slug}/p → items[].sellers[].commertialOffer
 *  2. Outras: JSON-LD "Product" da página (offers.price / lowPrice / availability)
 * Devolve null quando não dá para saber (loja bloqueia, formato desconhecido).
 */
export interface LivePrice {
  price: number;
  listPrice: number | null;
  inStock: boolean;
  source: "vtex" | "jsonld";
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
};

interface VtexOffer {
  Price?: number;
  ListPrice?: number;
  AvailableQuantity?: number;
}

async function vtex(u: URL, timeoutMs: number): Promise<LivePrice | null> {
  const m = u.pathname.match(/^\/(.+)\/p\/?$/);
  if (!m) return null;
  const res = await fetch(`${u.origin}/api/catalog_system/pub/products/search/${m[1]}/p`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
  const data = (await res.json().catch(() => null)) as { items?: { sellers?: { commertialOffer?: VtexOffer }[] }[] }[] | null;
  if (!Array.isArray(data)) return null;
  if (!data.length) return { price: 0, listPrice: null, inStock: false, source: "vtex" }; // produto saiu do catálogo
  const offers = (data[0]!.items ?? []).flatMap((i) => (i.sellers ?? []).map((s) => s.commertialOffer ?? {}));
  const available = offers.filter((o) => (o.AvailableQuantity ?? 0) > 0 && num(o.Price));
  const pool = available.length ? available : offers.filter((o) => num(o.Price));
  if (!pool.length) return null;
  const best = pool.reduce((a, b) => (num(b.Price)! < num(a.Price)! ? b : a));
  const price = num(best.Price)!;
  const list = num(best.ListPrice);
  return { price, listPrice: list && list > price ? list : null, inStock: available.length > 0, source: "vtex" };
}

function fromJsonLd(html: string): LivePrice | null {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!.trim());
    } catch {
      continue;
    }
    const nodes = (Array.isArray(data) ? data : [data]).flatMap((d) => ((d as { "@graph"?: unknown[] })?.["@graph"] ?? [d]) as Record<string, unknown>[]);
    for (const n of nodes) {
      if (!n || !String(n["@type"] ?? "").includes("Product")) continue;
      const offersRaw = n.offers as Record<string, unknown> | Record<string, unknown>[] | undefined;
      const offers = Array.isArray(offersRaw) ? offersRaw : offersRaw ? [offersRaw] : [];
      for (const o of offers) {
        const price = num(o.price ?? o.lowPrice);
        if (!price) continue;
        const avail = String(o.availability ?? "");
        return { price, listPrice: null, inStock: !/OutOfStock|SoldOut|Discontinued/i.test(avail), source: "jsonld" };
      }
    }
  }
  return null;
}

export async function livePrice(url: string, timeoutMs = 12_000): Promise<LivePrice | null> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  try {
    const v = await vtex(u, timeoutMs);
    if (v) return v;
  } catch {
    // segue para o JSON-LD
  }
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return fromJsonLd(await res.text());
  } catch {
    return null;
  }
}
