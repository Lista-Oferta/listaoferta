/**
 * Reclassificação em massa (rápida): calcula as categorias com classify.mjs (idêntico ao banco)
 * e envia só as que mudaram para public.category_staging. Depois aplique com a migração
 * "apply_category_staging" (atualiza tudo de uma vez com os índices pesados desligados).
 *   SUPABASE_SERVICE_ROLE_KEY=... node packages/db/taxonomy/stage.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classify, compile } from "./classify.mjs";
import { compileAttrs, extractAttrs } from "./attrs.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const URL_ = process.env.SUPABASE_URL ?? "https://bcavddmyxkodslzhlnzl.supabase.co";
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").replace(/[^\x21-\x7E]/g, "");
if (!KEY) throw new Error("defina SUPABASE_SERVICE_ROLE_KEY");
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };

async function rest(p, init = {}) {
  for (let i = 0; ; i++) {
    const r = await fetch(`${URL_}/rest/v1${p}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
    if (r.ok) return r.status === 201 || r.status === 204 ? null : r.json();
    if (i >= 4) throw new Error(`${p.slice(0, 80)}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
}
async function all(table, select) {
  const out = [];
  let last = null;
  for (;;) {
    const rows = await rest(`/${table}?select=${select}&order=id&limit=1000${last ? `&id=gt.${last}` : ""}`);
    out.push(...rows);
    if (rows.length < 1000) return out;
    last = rows.at(-1).id;
  }
}

const tax = JSON.parse(fs.readFileSync(path.join(here, "taxonomy.json"), "utf8"));
const model = compile(tax);
const resolvedAttrs = compileAttrs(JSON.parse(fs.readFileSync(path.join(here, "attributes.json"), "utf8")), tax);
const cats = await rest("/categories?select=id,slug");
const idBySlug = new Map(cats.map((c) => [c.slug, c.id]));
const slugById = new Map(cats.map((c) => [c.id, c.slug]));
const stores = new Map((await rest("/stores?select=id,name,segment")).map((s) => [s.id, s]));

console.log("[stage] baixando produtos e ofertas...");
const products = await all("products", "id,title,category_id,category_locked,attrs");
const offers = await all("offers", "id,product_id,store_id,category_hint");
const byProduct = new Map();
for (const o of offers) {
  if (!o.product_id) continue;
  const e = byProduct.get(o.product_id) ?? { store: null, hints: new Set() };
  if (e.store === null || o.store_id < e.store) e.store = o.store_id;
  if (o.category_hint) e.hints.add(o.category_hint);
  byProduct.set(o.product_id, e);
}
console.log(`[stage] ${products.length} produtos, ${offers.length} ofertas`);

const rows = [];
for (const p of products) {
  const e = byProduct.get(p.id);
  const s = e?.store != null ? stores.get(e.store) : null;
  const hint = e ? [...e.hints].sort().join(" | ") : "";
  const { slug } = classify(model, { title: p.title, hint, storeName: s?.name ?? "", storeSegment: s?.segment ?? "" });
  const cat = p.category_locked ? p.category_id : slug ? idBySlug.get(slug) ?? null : null;
  const catSlug = p.category_locked ? slugById.get(p.category_id) : slug;
  const attrs = extractAttrs(resolvedAttrs, catSlug, p.title);
  const same = JSON.stringify(Object.entries(attrs).sort()) === JSON.stringify(Object.entries(p.attrs ?? {}).sort());
  if (cat !== p.category_id || !same) rows.push({ product_id: p.id, category_id: cat, attrs });
}
console.log(`[stage] ${rows.length} produtos com categoria ou atributos novos; enviando...`);

await rest("/category_staging?product_id=not.is.null", { method: "DELETE" });
for (let i = 0; i < rows.length; i += 1000) {
  await rest("/category_staging", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows.slice(i, i + 1000)),
  });
}
console.log("[stage] pronto. Aplique com a migração apply_category_staging.");
