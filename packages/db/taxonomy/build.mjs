/**
 * Gera a migração com as categorias e lojas indicadas a partir de taxonomy.json.
 *   node packages/db/taxonomy/build.mjs [nome-do-arquivo.sql]
 * Depois: cd packages/db && npx supabase db push --remote
 * e reclassifique: node packages/db/taxonomy/reclassify.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const tax = JSON.parse(fs.readFileSync(path.join(here, "taxonomy.json"), "utf8"));
const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
const out = path.join(here, "..", "supabase", "migrations", process.argv[2] ?? `${stamp}_taxonomy_data.sql`);

const q = (s) => (s === null || s === undefined ? "null" : `'${String(s).replace(/'/g, "''")}'`);
const arr = (a) => (a && a.length ? `array[${a.map(q).join(", ")}]::text[]` : "'{}'::text[]");
// Categorias ficam na raiz do site: nenhum slug pode coincidir com página/arquivo do sistema
const { reserved, reservedPrefixes } = JSON.parse(fs.readFileSync(path.join(here, "reserved.json"), "utf8"));
const clash = tax.categories
  .flatMap((p) => [p.slug, ...p.children.map((c) => c.slug)])
  .filter((s) => reserved.includes(s) || reservedPrefixes.some((pre) => s.startsWith(pre)));
if (clash.length) throw new Error(`slug(s) de categoria reservado(s) pelo site: ${clash.join(", ")} (veja reserved.json)`);

const allWords =tax.categories.flatMap((p) => [p, ...p.children]).flatMap((c) => [...(c.kw ?? []), ...(c.neg ?? []), ...(c.req ?? []), ...(c.store ?? [])]);
const bad = allWords.filter((w) => w.includes("\\"));
if (bad.length) throw new Error(`taxonomy.json não pode ter barra invertida: ${bad.join(", ")}`);

const lines = [
  "-- GERADO por packages/db/taxonomy/build.mjs a partir de taxonomy.json — não edite à mão.",
  "",
];
const slugs = [];

tax.categories.forEach((p, i) => {
  slugs.push(p.slug);
  lines.push(
    `insert into public.categories (slug, name, path, parent_id, sort_order, priority, image_url, description, keywords, neg_keywords, req_keywords, store_keywords, require_parent)`,
    `values (${q(p.slug)}, ${q(p.name)}, ${q(p.slug)}, null, ${i + 1}, ${100 + i}, ${q(p.image ?? null)}, ${q(p.description ?? null)}, ${arr(p.kw)}, ${arr(p.neg)}, '{}'::text[], ${arr(p.store)}, false)`,
    `on conflict (slug) do update set name = excluded.name, path = excluded.path, parent_id = null, sort_order = excluded.sort_order,`,
    `  priority = excluded.priority, image_url = coalesce(excluded.image_url, public.categories.image_url), description = excluded.description,`,
    `  keywords = excluded.keywords, neg_keywords = excluded.neg_keywords, req_keywords = excluded.req_keywords,`,
    `  store_keywords = excluded.store_keywords, require_parent = excluded.require_parent;`,
    "",
  );
});

tax.categories.forEach((p, i) => {
  p.children.forEach((c, j) => {
    slugs.push(c.slug);
    lines.push(
      `insert into public.categories (slug, name, path, parent_id, sort_order, priority, image_url, description, keywords, neg_keywords, req_keywords, store_keywords, require_parent)`,
      `values (${q(c.slug)}, ${q(c.name)}, ${q(`${p.slug}/${c.slug}`)}, (select id from public.categories where slug = ${q(p.slug)}), ${(i + 1) * 100 + j + 1}, ${c.priority ?? 99}, ${q(c.image ?? null)}, ${q(c.description ?? null)}, ${arr(c.kw)}, ${arr(c.neg)}, ${arr(c.req)}, '{}'::text[], ${c.requireParent ? "true" : "false"})`,
      `on conflict (slug) do update set name = excluded.name, path = excluded.path, parent_id = excluded.parent_id, sort_order = excluded.sort_order,`,
      `  priority = excluded.priority, image_url = coalesce(excluded.image_url, public.categories.image_url), description = excluded.description,`,
      `  keywords = excluded.keywords, neg_keywords = excluded.neg_keywords, req_keywords = excluded.req_keywords,`,
      `  store_keywords = excluded.store_keywords, require_parent = excluded.require_parent;`,
      "",
    );
  });
});

lines.push(
  "-- Categorias que saíram da taxonomia",
  `update public.products set category_id = null where category_id in (select id from public.categories where slug not in (${slugs.map(q).join(", ")}));`,
  `delete from public.categories where slug not in (${slugs.map(q).join(", ")});`,
  "",
  "-- Lojas indicadas",
  "delete from public.store_category_hints;",
);
for (const [store, v] of Object.entries(tax.storeHints ?? {})) {
  const o = typeof v === "string" ? { slug: v } : v;
  lines.push(
    `insert into public.store_category_hints (store_key, category_id, weight, exclusive) select public.norm_key(${q(store)}), id, ${o.weight ?? 8}, ${o.exclusive ? "true" : "false"} from public.categories where slug = ${q(o.slug)} on conflict (store_key) do update set category_id = excluded.category_id, weight = excluded.weight, exclusive = excluded.exclusive;`,
  );
}
lines.push("");

// Atributos (filtros) por categoria, já resolvidos (subcategoria + herdados da principal)
const { compileAttrs } = await import("./attrs.mjs");
const spec = JSON.parse(fs.readFileSync(path.join(here, "attributes.json"), "utf8"));
const resolvedAttrs = compileAttrs(spec, tax);
lines.push("-- Atributos por categoria", "delete from public.category_attributes;");
for (const [slug, list] of resolvedAttrs) {
  list.forEach((a, i) => {
    const options = JSON.stringify(a.options.map(([v, , re]) => [v, re]));
    lines.push(
      `insert into public.category_attributes (category_id, position, key, label, options) select id, ${i}, ${q(a.key)}, ${q(a.label)}, ${q(options)}::jsonb from public.categories where slug = ${q(slug)};`,
    );
  });
}
lines.push("");

fs.writeFileSync(out, lines.join("\n"));
console.log(`gerado: ${path.relative(process.cwd(), out)} (${slugs.length} categorias, ${Object.keys(tax.storeHints ?? {}).length} lojas)`);
