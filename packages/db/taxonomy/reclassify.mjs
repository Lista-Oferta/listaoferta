/**
 * Reclassifica o catálogo no banco com a taxonomia atual e atualiza os caches.
 *   SUPABASE_SERVICE_ROLE_KEY=... node packages/db/taxonomy/reclassify.mjs [--check N] [--only-check]
 *     --check N     compara N produtos aleatórios: classificador do banco × classify.mjs (padrão 60)
 *     --only-check  só compara, não reclassifica
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classify, compile } from "./classify.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.SUPABASE_URL ?? "https://bcavddmyxkodslzhlnzl.supabase.co";
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").replace(/[^\x21-\x7E]/g, "");
if (!KEY) throw new Error("defina SUPABASE_SERVICE_ROLE_KEY");
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const args = process.argv.slice(2);
const checkN = args.includes("--check") ? Number(args[args.indexOf("--check") + 1]) : 60;

async function rest(p, init = {}) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${URL_}/rest/v1${p}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
    if (r.ok) return r.status === 204 ? null : r.json();
    if (i >= 4) throw new Error(`${p}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
}
const rpc = (fn, body) => rest(`/rpc/${fn}`, { method: "POST", body: JSON.stringify(body) });

// ---------- Comparação ----------
const tax = JSON.parse(fs.readFileSync(path.join(here, "taxonomy.json"), "utf8"));
const model = compile(tax);
const cats = await rest("/categories?select=id,slug");
const slugById = new Map(cats.map((c) => [c.id, c.slug]));
const stores = await rest("/stores?select=id,name,segment");
const storeById = new Map(stores.map((s) => [s.id, s]));

if (checkN > 0) {
  const sample = await rest(`/offers?select=title,store_id,category_hint&limit=${checkN}&offset=${Math.floor(Math.random() * 100000)}`);
  let same = 0;
  for (const o of sample) {
    const s = storeById.get(o.store_id) ?? {};
    const js = classify(model, { title: o.title, hint: o.category_hint ?? "", storeName: s.name ?? "", storeSegment: s.segment ?? "" }).slug;
    const dbId = await rpc("classify_product", { p_title: o.title, p_hint: o.category_hint, p_store_id: o.store_id });
    const db = slugById.get(dbId) ?? null;
    if (db === js) same++;
    else console.log(`  diferente: banco=${db} js=${js} | ${o.title.slice(0, 70)} | ${s.name}`);
  }
  console.log(`[check] ${same}/${sample.length} iguais`);
  if (same < sample.length * 0.98) {
    console.log("[check] divergência acima de 2% — corrija antes de reclassificar");
    process.exit(1);
  }
}
if (args.includes("--only-check")) process.exit(0);

// ---------- Reclassificação (várias frentes em paralelo, por faixa de id) ----------
const workers = args.includes("--workers") ? Number(args[args.indexOf("--workers") + 1]) : 4;
const BATCH = 300;
let total = 0;
let batches = 0;
const t0 = Date.now();
const bound = (i) => (i >= workers ? null : `${Math.floor((16 * i) / workers).toString(16)}0000000-0000-0000-0000-000000000000`);

async function worker(i) {
  let after = i === 0 ? null : bound(i);
  const end = bound(i + 1);
  for (;;) {
    const r = await rpc("classify_products_batch", { p_after: after, p_limit: BATCH, p_all: true });
    batches++;
    total += r.updated;
    if (!r.last_id || (end && r.last_id >= end)) return;
    after = r.last_id;
    if (batches % 20 === 0) console.log(`[reclassify] ${batches} lotes, ${total} alterados, ${Math.round((Date.now() - t0) / 1000)}s`);
  }
}
await Promise.all(Array.from({ length: workers }, (_, i) => worker(i)));
console.log(`[reclassify] fim: ${total} produtos mudaram de categoria em ${batches} lotes (${Math.round((Date.now() - t0) / 1000)}s)`);

console.log("[cache] atualizando vitrine, contagens e filtros...");
await rpc("refresh_home_cache", {});
console.log("[cache] ok");
