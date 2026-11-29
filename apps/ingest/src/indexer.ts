import type { SupabaseClient } from "@supabase/supabase-js";
import { applyProductIndexSettings, createSearchClient, PRODUCTS_INDEX, type ProductDoc } from "@listaoferta/search";
import type { Env } from "./env";

const CHUNK = 500;

/**
 * Reindexa no Meilisearch os produtos informados (remove os que ficaram sem oferta).
 * Sem MEILI_HOST/MEILI_ADMIN_KEY não faz nada: a busca usa o Postgres, que já fica
 * atualizado pelos triggers (refresh_product_stats / products_search_vector).
 */
export async function reindexProducts(env: Pick<Env, "MEILI_HOST" | "MEILI_ADMIN_KEY">, db: SupabaseClient, productIds: string[]) {
  if (!productIds.length || !env.MEILI_HOST || !env.MEILI_ADMIN_KEY) return { indexed: 0, removed: 0 };
  const meili = createSearchClient(env.MEILI_HOST, env.MEILI_ADMIN_KEY);
  const index = meili.index<ProductDoc>(PRODUCTS_INDEX);
  let indexed = 0;
  let removed = 0;

  for (let i = 0; i < productIds.length; i += CHUNK) {
    const ids = productIds.slice(i, i + CHUNK);
    const { data, error } = await db.rpc("product_docs", { p_ids: ids });
    if (error) throw new Error(`product_docs: ${error.message}`);

    const docs = (data ?? []) as ProductDoc[];
    const live = docs.filter((d) => d.offerCount > 0);
    const liveIds = new Set(live.map((d) => d.id));
    const dead = ids.filter((id) => !liveIds.has(id));

    if (live.length) await index.addDocuments(live, { primaryKey: "id" });
    if (dead.length) await index.deleteDocuments(dead);
    indexed += live.length;
    removed += dead.length;
  }
  return { indexed, removed };
}

/** Reindexação completa (ex.: depois de mudar o formato do documento). */
export async function reindexAll(env: Env, db: SupabaseClient) {
  if (!env.MEILI_HOST || !env.MEILI_ADMIN_KEY) return { indexed: 0 };
  let after: string | null = null;
  let total = 0;
  for (;;) {
    const { data, error } = await db.rpc("product_ids_after", { p_after: after, p_limit: CHUNK });
    if (error) throw new Error(`product_ids_after: ${error.message}`);
    const ids = (data ?? []) as string[];
    if (!ids.length) break;
    const r = await reindexProducts(env, db, ids);
    total += r.indexed;
    after = ids[ids.length - 1]!;
  }
  return { indexed: total };
}

export async function setupIndex(env: Env) {
  if (!env.MEILI_HOST || !env.MEILI_ADMIN_KEY) throw new Error("Meilisearch não configurado (a busca usa o Postgres)");
  const meili = createSearchClient(env.MEILI_HOST, env.MEILI_ADMIN_KEY);
  await meili.createIndex(PRODUCTS_INDEX, { primaryKey: "id" }).catch(() => undefined); // já existe → ok
  await applyProductIndexSettings(meili);
}
