/**
 * Classificador por pontuação — versão JS, espelho exato de public.classify_product() no banco.
 * Serve para testar a taxonomia contra o catálogo real antes de gerar a migração.
 *
 * Pontuação (maior vence; empate → menor priority):
 *   título casa palavra da categoria ........ 7  (12 se estiver nas 3 primeiras palavras)
 *   categoria informada pela loja/feed ....... 6
 *   loja indicada para a categoria ........... 8  (storeHints)
 *   ramo/nome da loja casa a principal ....... 4  (só categorias principais)
 *   subcategoria soma o sinal da principal; palavra "neg" no título exclui; "req" exige
 *   uma palavra extra (ou a loja apontar para a subcategoria); "requireParent" exige sinal da principal.
 *   Mínimo para classificar: 4.
 */

export const norm = (s) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const rx = (list) => (list && list.length ? new RegExp(`(?<![a-z0-9_])(?:${list.join("|")})(?![a-z0-9_])`) : null);
const head = (t) => t.split(" ").slice(0, 3).join(" ");

export function compile(tax) {
  const parents = tax.categories.map((p, i) => ({
    slug: p.slug,
    priority: 100 + i,
    kw: rx(p.kw),
    neg: rx(p.neg),
    store: rx(p.store),
    children: p.children.map((c) => ({
      slug: c.slug,
      priority: c.priority ?? 99,
      kw: rx(c.kw),
      neg: rx(c.neg),
      req: rx(c.req),
      requireParent: !!c.requireParent,
    })),
  }));
  const parentOf = new Map();
  for (const p of parents) {
    parentOf.set(p.slug, p.slug);
    for (const c of p.children) parentOf.set(c.slug, p.slug);
  }
  const hints = new Map(
    Object.entries(tax.storeHints ?? {}).map(([k, v]) => {
      const slug = typeof v === "string" ? v : v.slug;
      const o = typeof v === "object" ? v : {};
      return [norm(k), { slug, exclusive: !!o.exclusive, weight: o.weight ?? 8, parent: parentOf.get(slug) }];
    }),
  );
  return { parents, hints };
}

/** @returns {{slug: string|null, score: number}} */
export function classify(model, { title, hint = "", storeName = "", storeSegment = "" }) {
  const t = norm(title);
  const h = head(t);
  const ht = norm(hint);
  const st = norm(`${storeSegment} ${storeName}`);
  const hintInfo = model.hints.get(norm(storeName)) ?? null;
  const storeHint = hintInfo?.slug ?? null;

  let best = { slug: null, score: 0, priority: 1e9 };
  const consider = (slug, score, priority) => {
    if (score < 4) return;
    if (score > best.score || (score === best.score && priority < best.priority)) best = { slug, score, priority };
  };

  for (const p of model.parents) {
    // Loja exclusiva: só a principal da categoria indicada (e as subcategorias dela)
    if (hintInfo?.exclusive && p.slug !== hintInfo.parent) continue;
    if (p.neg && p.neg.test(t) && !(hintInfo?.exclusive)) continue;
    let psig = 0;
    if (p.store && p.store.test(st)) psig += 4;
    if (storeHint === p.slug) psig += hintInfo.weight;
    else if (storeHint && p.children.some((c) => c.slug === storeHint)) psig += 4;
    if (p.kw && p.kw.test(t)) psig += p.kw.test(h) ? 12 : 7;
    if (p.kw && ht && p.kw.test(ht)) psig += 6;
    consider(p.slug, psig, p.priority);

    for (const c of p.children) {
      if (c.requireParent && psig === 0) continue;
      if (c.neg && c.neg.test(t)) continue;
      let own = 0;
      if (c.kw && c.kw.test(t)) {
        const reqOk = !c.req || c.req.test(t) || storeHint === c.slug;
        if (reqOk) own += c.kw.test(h) ? 12 : 7;
      }
      if (c.kw && ht && c.kw.test(ht)) own += 6;
      if (storeHint === c.slug) own += hintInfo.weight;
      if (own === 0) continue;
      consider(c.slug, own + psig, c.priority);
    }
  }
  return { slug: best.slug, score: best.score };
}
