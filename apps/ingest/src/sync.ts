import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffiliateAdapter, NormalizedOffer } from "@listaoferta/affiliates";
import { MIN_PRICE, slugify } from "@listaoferta/affiliates";
import { reindexProducts } from "./indexer";
import type { Env } from "./env";

const BATCH = 200;
const MATCH_BATCH = 100;

function chunks<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Mapa networkStoreId → stores.id para uma rede. */
async function storeIdMap(db: SupabaseClient, network: string) {
  const { data, error } = await db.from("stores").select("id, network_store_id").eq("network", network);
  if (error) throw new Error(`stores: ${error.message}`);
  return new Map((data ?? []).map((s) => [s.network_store_id as string, s.id as number]));
}

// ---------- Lojas ----------

export async function syncStores(db: SupabaseClient, adapter: AffiliateAdapter) {
  const stores = await adapter.fetchStores();
  const { data: existing } = await db.from("stores").select("slug, network, network_store_id");
  const taken = new Map((existing ?? []).map((s) => [s.slug as string, `${s.network}:${s.network_store_id}`]));

  const rows = stores.map((s) => {
    // slug é único entre redes: se outra rede já usa, sufixa com a rede
    const key = `${s.network}:${s.networkStoreId}`;
    let slug = s.slug || slugify(s.name);
    if (taken.has(slug) && taken.get(slug) !== key) slug = `${slug}-${s.network}`;
    taken.set(slug, key);
    return {
      network: s.network,
      network_store_id: s.networkStoreId,
      name: s.name,
      slug,
      logo_url: s.logoUrl ?? null,
      website_url: s.websiteUrl ?? null,
      segment: s.segment ?? null,
    };
  });

  for (const batch of chunks(rows, BATCH)) {
    const { error } = await db.from("stores").upsert(batch, { onConflict: "network,network_store_id" });
    if (error) throw new Error(`upsert stores: ${error.message}`);
  }
  return rows.map((r) => r.network_store_id);
}

// ---------- Ofertas ----------

export async function upsertOffers(env: Pick<Env, "MEILI_HOST" | "MEILI_ADMIN_KEY">, db: SupabaseClient, network: string, offers: NormalizedOffer[]) {
  if (!offers.length) return { offers: 0, products: 0 };
  const stores = await storeIdMap(db, network);
  const now = new Date().toISOString();

  // Dedup por (loja, externalId) — o upsert falha se o mesmo item vier 2x no lote
  const unique = new Map<string, NormalizedOffer>();
  for (const o of offers) unique.set(`${o.networkStoreId}:${o.externalId}`, o);

  const known = [...unique.values()].filter((o) => stores.has(o.networkStoreId));
  if (known.length < unique.size) {
    const missing = new Set([...unique.values()].filter((o) => !stores.has(o.networkStoreId)).map((o) => o.networkStoreId));
    console.warn(`[ingest] ${unique.size - known.length} ofertas ignoradas: loja não cadastrada (${[...missing].slice(0, 5).join(", ")})`);
  }

  // Catálogo enxuto (plano gratuito do Supabase): fora de estoque e abaixo de R$ 20 não entram
  // (e a que já existe é apagada); bloqueadas (link morto, variação, acima do limite) não voltam;
  // loja no limite de produtos só atualiza as que já tem.
  const accepted: NormalizedOffer[] = [];
  const byStore = new Map<number, NormalizedOffer[]>();
  for (const o of known) {
    const sid = stores.get(o.networkStoreId)!;
    byStore.set(sid, [...(byStore.get(sid) ?? []), o]);
  }
  for (const [sid, list] of byStore) {
    const ok = (o: NormalizedOffer) => o.inStock && o.price >= MIN_PRICE;
    const { data, error } = await db.rpc("offer_import_prepare", {
      p_store: sid,
      p_ids: list.filter(ok).map((o) => o.externalId),
      p_gone: list.filter((o) => !ok(o)).map((o) => o.externalId),
    });
    if (error) throw new Error(`offer_import_prepare: ${error.message}`);
    const r = data as { count: number; cap: number; existing: string[]; blocked: string[] };
    const existing = new Set(r.existing);
    const blocked = new Set(r.blocked);
    let room = Math.max(0, r.cap - r.count);
    for (const o of list) {
      if (!ok(o) || blocked.has(o.externalId)) continue;
      if (existing.has(o.externalId)) accepted.push(o);
      else if (room > 0) {
        accepted.push(o);
        room--;
      }
    }
  }

  const rows = accepted
    .map((o) => ({
      store_id: stores.get(o.networkStoreId)!,
      external_id: o.externalId,
      title: o.title,
      gtin: o.gtin ?? null,
      url: o.url,
      affiliate_url: o.affiliateUrl,
      image_url: o.imageUrl ?? null,
      price: o.price,
      list_price: o.listPrice ?? null,
      installments: o.installments ?? null,
      shipping_price: o.shippingPrice ?? null,
      brand: o.brand ?? null,
      category_hint: o.categoryHint ?? null,
      in_stock: o.inStock,
      raw: (o.raw ?? null) as object | null,
      variants: o.variants ?? null,
      last_seen_at: now,
    }));

  const offerIds: string[] = [];
  for (const batch of chunks(rows, BATCH)) {
    const { data, error } = await db
      .from("offers")
      .upsert(batch, { onConflict: "store_id,external_id" })
      .select("id");
    if (error) throw new Error(`upsert offers: ${error.message}`);
    offerIds.push(...(data ?? []).map((r) => r.id as string));
  }

  // Casar ofertas com produtos é pesado (classifica e cria produtos): lotes pequenos e,
  // se estourar o tempo do banco, divide o lote ao meio e tenta de novo.
  const productIds: string[] = [];
  const match = async (ids: string[]): Promise<void> => {
    const { data, error } = await db.rpc("match_offers", { p_offer_ids: ids });
    if (!error) {
      productIds.push(...((data ?? []) as string[]));
      return;
    }
    if (/timeout/i.test(error.message) && ids.length > 5) {
      const half = Math.ceil(ids.length / 2);
      await match(ids.slice(0, half));
      await match(ids.slice(half));
      return;
    }
    throw new Error(`match_offers: ${error.message}`);
  };
  for (const batch of chunks(offerIds, MATCH_BATCH)) await match(batch);

  await reindexProducts(env, db, [...new Set(productIds)]);
  return { offers: rows.length, products: productIds.length };
}

// ---------- Cupons ----------

export async function syncCoupons(db: SupabaseClient, adapter: AffiliateAdapter) {
  const coupons = await adapter.fetchCoupons();
  const stores = await storeIdMap(db, adapter.network);
  // loja pausada (stores.is_active = false, ex.: afiliação suspensa): os cupons dela não entram
  const { data: paused } = await db.from("stores").select("network_store_id").eq("network", adapter.network).eq("is_active", false);
  for (const s of paused ?? []) stores.delete(s.network_store_id as string);
  const rows = coupons
    .filter((c) => stores.has(c.networkStoreId))
    .map((c) => ({
      store_id: stores.get(c.networkStoreId)!,
      network: c.network,
      external_id: c.externalId,
      code: c.code ?? null,
      title: c.title,
      description: c.description ?? null,
      discount_type: c.discountType,
      discount_value: c.discountValue ?? null,
      min_purchase: c.minPurchase ?? null,
      affiliate_url: c.affiliateUrl,
      starts_at: c.startsAt ?? null,
      expires_at: c.expiresAt ?? null,
      is_active: true,
    }));

  for (const batch of chunks(rows, BATCH)) {
    const { error } = await db.from("coupons").upsert(batch, { onConflict: "network,external_id" });
    if (error) throw new Error(`upsert coupons: ${error.message}`);
  }

  // Desativa cupons desta rede que não vieram mais no feed
  const seen = new Set(rows.map((r) => r.external_id));
  const { data: active } = await db
    .from("coupons")
    .select("id, external_id")
    .eq("network", adapter.network)
    .eq("is_active", true);
  const gone = (active ?? []).filter((c) => !seen.has(c.external_id as string)).map((c) => c.id as string);
  for (const batch of chunks(gone, BATCH)) {
    await db.from("coupons").update({ is_active: false }).in("id", batch);
  }
  return { upserted: rows.length, deactivated: gone.length };
}

// ---------- Manutenção ----------

export async function expireStale(env: Env, db: SupabaseClient, hours = 48) {
  const { data, error } = await db.rpc("expire_stale_offers", { p_hours: hours });
  if (error) throw new Error(`expire_stale_offers: ${error.message}`);
  const ids = (data ?? []) as string[];
  await reindexProducts(env, db, ids);
  return { products: ids.length };
}
