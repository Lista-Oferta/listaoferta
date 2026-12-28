/**
 * Rotina de preços (GitHub Actions a cada 3 h; 2x por dia com o repositório privado): corrige o atraso dos feeds de afiliados conferindo o preço
 * DIRETO NA LOJA, só das ofertas que aparecem (vitrines da home, personas, topo e posts dos últimos 14 dias).
 * Leve para o banco: poucas centenas de ofertas lidas e só grava o que mudou.
 *   - preço/estoque mudou → atualiza a oferta (o gatilho recalcula o produto e o histórico de preço);
 *   - loja não informa (ex.: KaBuM bloqueia) → não grava nada (o feed diário da Awin cuida).
 * Se algo mudou, atualiza as vitrines e o topo da home.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY · Uso: pnpm --filter @listaoferta/ingest prices:refresh [-- --dry-run]
 */
import { createServiceClient } from "@listaoferta/db";
import { livePrice } from "@listaoferta/affiliates";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};
const DRY = process.argv.includes("--dry-run");
const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));

// 1. Produtos que aparecem: vitrines e topo (home_cache) + posts publicados nos últimos 14 dias
const { data: caches } = await db.from("home_cache").select("key, data").or("key.like.section:*,key.eq.hero");
const slugs = new Set<string>();
for (const c of (caches ?? []) as { data: { slug?: string }[] }[]) for (const p of c.data ?? []) if (p?.slug) slugs.add(p.slug);
const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
const { data: posts } = await db.from("studio_posts").select("product_ref").gte("published_at", since);
for (const p of (posts ?? []) as { product_ref: string }[]) slugs.add(p.product_ref);

const ids: string[] = [];
const imgs: { id: string; image_url: string | null }[] = [];
const slugList = [...slugs];
for (let i = 0; i < slugList.length; i += 200) {
  const { data } = await db.from("products").select("id, image_url").in("slug", slugList.slice(i, i + 200));
  const rows = (data ?? []) as { id: string; image_url: string | null }[];
  ids.push(...rows.map((r) => r.id));
  imgs.push(...rows);
}

// 1b. Foto real? (placeholder ou foto quebrada → apaga a foto; o produto sai das vitrines, do topo e do blog)
const PLACEHOLDER_IMG = /noimage|no-image|no_image|sem[-_]?(foto|imagem)|placeholder|ilustrativ|indisponivel|default[-_.]|image-not-found|notfound/i;
async function imageOk(url: string) {
  if (PLACEHOLDER_IMG.test(url)) return false;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.listaoferta.com.br/" }, signal: AbortSignal.timeout(15_000) });
      const type = r.headers.get("content-type") ?? "";
      await r.body?.cancel();
      if (r.ok) return type.startsWith("image/") && Number(r.headers.get("content-length") ?? 1000) > 400;
      if (r.status >= 400 && r.status < 500 && r.status !== 429) return false;
    } catch {
      // rede: tenta de novo; na dúvida, mantém a foto
    }
  }
  return true;
}
let badImages = 0;
for (let k = 0; k < imgs.length; k += 8) {
  await Promise.all(
    imgs.slice(k, k + 8).map(async (p) => {
      if (!p.image_url || (await imageOk(p.image_url))) return;
      badImages++;
      console.log(`[preços] FOTO RUIM · ${p.image_url.slice(0, 90)}`);
      if (!DRY) await db.from("products").update({ image_url: null }).eq("id", p.id);
    }),
  );
}
type Offer = { id: string; url: string | null; price: number; list_price: number | null; in_stock: boolean };
const offers: Offer[] = [];
for (let i = 0; i < ids.length; i += 200) {
  const { data } = await db.from("offers").select("id, url, price, list_price, in_stock").in("product_id", ids.slice(i, i + 200)).is("link_dead_at", null);
  offers.push(...((data ?? []) as Offer[]).filter((o) => o.url));
}
console.log(`[preços] ${slugs.size} produtos em destaque · ${offers.length} ofertas para conferir${DRY ? " (dry-run)" : ""}`);

// 2. Confere na loja (até 6 ao mesmo tempo; até 2 por loja)
const perHost = new Map<string, number>();
// loja que não informou nenhum preço nas primeiras tentativas (ex.: bloqueia robô): pula o resto dela nesta rodada
const GIVE_UP_AFTER = 15;
const silent = new Map<string, number>(); // falhas seguidas sem nenhum sucesso; -1 = a loja informa
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let i = 0, unknown = 0, skipped = 0;
const changes: { o: Offer; price: number; list: number | null; stock: boolean }[] = [];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (i < offers.length) {
      const o = offers[i++]!;
      const host = new URL(o.url!).host;
      while ((perHost.get(host) ?? 0) >= 2) await sleep(100);
      if ((silent.get(host) ?? 0) >= GIVE_UP_AFTER) {
        skipped++;
        continue;
      }
      perHost.set(host, (perHost.get(host) ?? 0) + 1);
      const live = await livePrice(o.url!).catch(() => null);
      perHost.set(host, (perHost.get(host) ?? 1) - 1);
      if (!live) {
        unknown++;
        if (silent.get(host) !== -1) silent.set(host, (silent.get(host) ?? 0) + 1);
        continue;
      }
      silent.set(host, -1);
      const stock = live.inStock && live.price > 0;
      const price = stock ? live.price : Number(o.price);
      const list = live.listPrice && live.listPrice > price ? live.listPrice : null;
      const priceChanged = stock && Math.abs(price - Number(o.price)) / Number(o.price) > 0.005;
      if (priceChanged || stock !== o.in_stock) changes.push({ o, price, list, stock });
    }
  }),
);

// 3. Grava só o que mudou (price_checked_at protege a correção por 6 h contra o feed atrasado)
const now = new Date().toISOString();
for (const c of changes) {
  console.log(`[preços] ${c.o.in_stock && !c.stock ? "SEM ESTOQUE" : `${c.o.price} → ${c.price}`} · ${c.o.url!.slice(0, 80)}`);
  if (!DRY) {
    const { error } = await db.from("offers").update({ price: c.price, list_price: c.list, in_stock: c.stock, price_checked_at: now }).eq("id", c.o.id);
    if (error) console.error(`[preços] erro: ${error.message}`);
  }
}

// 4. Vitrines e topo da home com os preços novos
if ((changes.length || badImages) && !DRY) {
  for (const fn of ["refresh_home_curation", "refresh_home_hero"]) {
    const { error } = await db.rpc(fn);
    if (error) console.error(`[preços] ${fn}: ${error.message}`);
  }
}
console.log(`[preços] fim · fotos ruins ${badImages} · mudaram ${changes.length} · loja não informa ${unknown} · puladas ${skipped} · iguais ${offers.length - changes.length - unknown - skipped}`);
