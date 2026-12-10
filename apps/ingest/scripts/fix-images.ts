/**
 * Conserta fotos vazias ou "sem imagem" (images*.productserve.com/noimage.gif da Awin, ex.: Fast Shop) buscando a foto
 * real na loja: lojas VTEX (URL termina em /p) pela API pública de catálogo, em 400 px.
 * Leve: só produtos com noimage ou sem foto, 3 por vez por loja, grava 1 linha por produto consertado.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY · Uso: tsx scripts/fix-images.ts [--store=fastshop] [--limit=2000] [--dry-run]
 */
import { createServiceClient } from "@listaoferta/db";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DRY = process.argv.includes("--dry-run");
const LIMIT = Number(arg("limit")) || 2000;
const db = createServiceClient(clean(process.env.SUPABASE_URL), clean(process.env.SUPABASE_SERVICE_ROLE_KEY));
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

// produtos com foto ruim
// (sem foto, a limpeza do catálogo tira o produto depois de 2 dias: product_excluded_reason)
const { data: prods, error } = await db
  .from("products")
  .select("id")
  .or("image_url.like.%noimage%,image_url.is.null,image_url.eq.")
  .gt("offer_count", 0)
  .limit(LIMIT);
if (error) throw error;
const ids = (prods ?? []).map((p) => p.id as string);
console.log(`[fotos] ${ids.length} produtos sem foto ou com "sem imagem"`);

// uma oferta de loja VTEX de cada produto
type Row = { product_id: string; url: string; store_id: number };
const todo = new Map<string, Row>();
for (let i = 0; i < ids.length; i += 200) {
  let q = db.from("offers").select("product_id, url, store_id, stores!inner(slug)").in("product_id", ids.slice(i, i + 200)).like("url", "%/p%");
  const store = arg("store");
  if (store) q = q.eq("stores.slug", store);
  const { data } = await q;
  for (const r of (data ?? []) as unknown as Row[]) if (!todo.has(r.product_id) && /\/p(\?|$)/.test(r.url)) todo.set(r.product_id, r);
}
console.log(`[fotos] ${todo.size} com oferta em loja VTEX`);

async function vtexImage(url: string): Promise<string | null> {
  const u = new URL(url);
  const m = u.pathname.match(/^\/(.+)\/p\/?$/);
  if (!m) return null;
  const res = await fetch(`${u.origin}/api/catalog_system/pub/products/search/${m[1]}/p`, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 5000));
    return vtexImage(url);
  }
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { items?: { images?: { imageUrl?: string }[] }[] }[] | null;
  const img = data?.[0]?.items?.[0]?.images?.[0]?.imageUrl;
  return img && /^https:\/\//.test(img) ? img.replace(/\/ids\/(\d+)\//, "/ids/$1-400-400/") : null;
}

const list = [...todo.values()];
let i = 0, fixed = 0, miss = 0;
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (i < list.length) {
      const r = list[i++]!;
      const img = await vtexImage(r.url).catch(() => null);
      await new Promise((res) => setTimeout(res, 250));
      if (!img) {
        miss++;
        continue;
      }
      fixed++;
      if (!DRY) {
        await db.from("products").update({ image_url: img }).eq("id", r.product_id);
        await db.from("offers").update({ image_url: img }).eq("product_id", r.product_id).eq("store_id", r.store_id);
      } else if (fixed <= 3) console.log(`[fotos] ${img}`);
      if ((fixed + miss) % 100 === 0) console.log(`[fotos] ${fixed + miss}/${list.length}…`);
    }
  }),
);
console.log(`[fotos] fim · consertadas ${fixed} · sem foto na loja ${miss}${DRY ? " (dry-run)" : ""}`);
if (fixed && !DRY) {
  const { error: e } = await db.rpc("refresh_home_curation");
  if (e) console.error(`[fotos] refresh_home_curation: ${e.message}`);
}
