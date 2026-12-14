import { publicDb } from "./db";

/**
 * Produtos da seleção de SEO (products.seo_index; ver docs/seo-produtos.md).
 * Os robôs de IA podem ler só esses produtos: a lista de slugs vem pronta do home_cache ('seo:slugs',
 * gravada 1x por dia por refresh_seo_products) e fica na memória do Worker e no cache da borda,
 * então o robô de IA num produto fora da lista leva 403 sem tocar no banco.
 */
const TTL = 6 * 3600 * 1000;
const CACHE_URL = "https://www.listaoferta.com.br/__cache/seo-slugs";
let mem: { at: number; set: Set<string> } | null = null;

export async function seoSlugs(): Promise<Set<string> | null> {
  if (mem && Date.now() - mem.at < TTL) return mem.set;
  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  try {
    const hit = await cache?.match(CACHE_URL);
    if (hit) {
      mem = { at: Date.now(), set: new Set((await hit.json()) as string[]) };
      return mem.set;
    }
    const db = publicDb();
    if (!db) return mem?.set ?? null;
    const { data } = await db.from("home_cache").select("data").eq("key", "seo:slugs").maybeSingle();
    const list = ((data as { data?: string[] } | null)?.data ?? []) as string[];
    if (!list.length) return mem?.set ?? null;
    mem = { at: Date.now(), set: new Set(list) };
    await cache?.put(CACHE_URL, new Response(JSON.stringify(list), { headers: { "Cache-Control": "public, max-age=21600", "Content-Type": "application/json" } }));
    return mem.set;
  } catch {
    return mem?.set ?? null;
  }
}
