/**
 * Extração de atributos do título — espelho exato de public.extract_attrs() no banco.
 */
import { norm } from "./classify.mjs";

const rx = (re) => new RegExp(`(?<![a-z0-9_])(?:${re})(?![a-z0-9_])`);

/**
 * Resolve a lista de atributos de cada categoria (principal + subcategoria).
 * Ordem: atributos próprios da subcategoria primeiro, depois os da principal (a subcategoria
 * pode redefinir a mesma key).
 * @returns Map<slug, Array<{key,label,options:[[valor, RegExp, fonte]]}>>
 */
export function compileAttrs(spec, tax) {
  const parentOf = new Map();
  const all = [];
  for (const p of tax.categories) {
    all.push(p.slug);
    parentOf.set(p.slug, null);
    for (const c of p.children) {
      all.push(c.slug);
      parentOf.set(c.slug, p.slug);
    }
  }
  const own = new Map(all.map((s) => [s, []]));
  for (const a of spec.attributes) {
    for (const s of a.categories) {
      if (!own.has(s)) throw new Error(`atributo ${a.key}: categoria desconhecida ${s}`);
      own.get(s).push({ key: a.key, label: a.label, options: a.options.map(([v, re]) => [v, rx(re), re]) });
    }
  }
  const resolved = new Map();
  for (const s of all) {
    const parent = parentOf.get(s);
    const mine = own.get(s);
    const inherited = parent ? own.get(parent).filter((a) => !mine.some((m) => m.key === a.key)) : [];
    resolved.set(s, [...mine, ...inherited]);
  }
  return resolved;
}

/** @returns {Record<string,string>} */
export function extractAttrs(resolved, slug, title) {
  const list = slug ? resolved.get(slug) : null;
  if (!list?.length) return {};
  const t = norm(title);
  const out = {};
  for (const a of list) {
    if (a.key in out) continue;
    for (const [v, re] of a.options) {
      if (re.test(t)) {
        out[a.key] = v;
        break;
      }
    }
  }
  return out;
}
