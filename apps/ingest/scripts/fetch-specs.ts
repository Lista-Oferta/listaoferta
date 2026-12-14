/**
 * Ficha técnica completa dos produtos da seleção de SEO (products.seo_index, ~11 mil; docs/seo-produtos.md).
 * Só esses: o resto do catálogo não é lido.
 *   - Lojas VTEX (URL termina em /p): API pública de catálogo → allSpecifications (ficha) + description (fonte do texto)
 *   - Outras: JSON-LD "Product" da página (additionalProperty, cor, gtin, mpn, description)
 *   - Lojas que bloqueiam robô (KaBuM, Centauro, adidas, Beleza na Web, Dafiti): ficam sem ficha da loja
 *     (o site usa os atributos do título e o texto próprio).
 * Grava em public.product_content (specs, specs_source, specs_at, store_desc). Não mexe no texto próprio.
 * Por padrão só busca quem nunca foi buscado ou foi há 60+ dias.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Uso: pnpm --filter @listaoferta/ingest specs:fetch [-- --limit=500] [--store=asics] [--dry-run] [--all]
 */
import { createServiceClient } from "@listaoferta/db";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const DRY = process.argv.includes("--dry-run");
const ALL = process.argv.includes("--all");
const LIMIT = Number(arg("limit") ?? 0) || Infinity;
const ONLY_STORE = arg("store");
const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
/** Lojas que respondem 403 a robô: nem tenta (economiza tempo). */
const BLOCKED = new Set(["kabum", "centauro", "adidas", "beleza-na-web", "dafiti", "oboticario"]);
/** Campos internos das lojas VTEX que não são característica do produto. */
const JUNK = /^(v[ií]deos?|pe[cç]as$|p[aá]ginas$|idade m[ií]nima|sazonal|fabricante$|sellerid|sku|filtro|cluster|custom_?label|meli_|ksp_|qtd|limite|naorecomendado|codproerp|idmodelo|mundo|titulo|subtitulo|recomenda|cor \(identificador\)|departamento|categoria|subcategoria|google|ean|id |id$|ordem|destaque|selo|tag|flag|promo|frete|vitrine|busca|palavras|keywords|seo|url|link|video|imagem|foto|banner|tabela de medidas|guia|cuidados|informa[cç][oõ]es adicionais|descri[cç][aã]o|sinopse|especifica[cç][oõ]es t[eé]cnicas|conte[uú]do da embalagem|itens inclusos|modo de uso|composi[cç][aã]o completa)/i;
/** Campos longos que viram fonte do texto (não ficha). */
const LONG_SOURCE = /^(descri[cç][aã]o|sinopse|especifica[cç][oõ]es t[eé]cnicas|conte[uú]do da embalagem|itens inclusos|modo de uso|benef[ií]cios|defini[cç][aã]o da tecnologia|tecnologias)/i;

const strip = (s: string) =>
  s.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|div|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();

type Spec = { n: string; v: string };
type Result = { specs: Spec[]; source: "vtex" | "jsonld"; desc: string } | null;

/** VALOR EM CAIXA ALTA → "Valor em Caixa Alta" (siglas curtas ficam); tira o " LV" que livrarias põem no fim. */
const unshout = (s: string) => {
  const letters = s.replace(/[^A-Za-zÀ-ÿ]/g, "");
  if (letters.length < 4 || letters !== letters.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s(/-])([a-zà-ÿ])/g, (_m, a, b) => a + b.toUpperCase())
    .replace(/\b(De|Da|Do|Das|Dos|E|Em|Com|Para|A|O)\b/g, (w, _x, i) => (i === 0 ? w : w.toLowerCase()));
};
function addSpec(out: Spec[], n: string, v: unknown) {
  const name = strip(String(n)).replace(/:$/, "");
  const value = unshout(strip(Array.isArray(v) ? v.join(", ") : String(v ?? "")).replace(/\n/g, "; ").replace(/\s+LV$/i, ""));
  if (/https?:\/\//i.test(value)) return;
  if (/^peso$/i.test(name) && /^[\d.,]+$/.test(value)) return; // sem unidade não dá para saber
  if (!name || !value || value.length > 160 || /^(n[aã]o|sim)?$/i.test(value) && !value) return;
  if (/^(-|n\/a|null|undefined|0)$/i.test(value)) return;
  if (out.some((s) => s.n.toLowerCase() === name.toLowerCase())) return;
  out.push({ n: name.charAt(0).toUpperCase() + name.slice(1), v: value });
}

async function vtex(u: URL): Promise<Result> {
  const m = u.pathname.match(/^(\/[a-z]{2})?\/(.+)\/p\/?$/);
  if (!m) return null;
  const bases = m[1] ? [`${u.origin}${m[1]}`, u.origin] : [u.origin];
  for (const base of bases) {
    const r = await fetch(`${base}/api/catalog_system/pub/products/search/${m[2]}/p`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!r?.ok || !(r.headers.get("content-type") ?? "").includes("json")) continue;
    const data = (await r.json().catch(() => null)) as Record<string, unknown>[] | null;
    if (!Array.isArray(data) || !data[0]) continue;
    const p = data[0];
    const specs: Spec[] = [];
    const longs: string[] = [];
    for (const k of (p.allSpecifications as string[] | undefined) ?? []) {
      const v = p[k] as string[] | undefined;
      if (!v?.length) continue;
      if (LONG_SOURCE.test(k)) longs.push(strip(v.join("\n")));
      else if (!JUNK.test(k.trim())) addSpec(specs, k, v);
    }
    const desc = [strip(String(p.description ?? "")), ...longs].filter(Boolean).join("\n").slice(0, 2000);
    return { specs: specs.slice(0, 40), source: "vtex", desc };
  }
  return null;
}

async function jsonld(url: string): Promise<Result> {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r?.ok) return null;
  const html = await r.text();
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]!.trim());
    } catch {
      continue;
    }
    const nodes = (Array.isArray(data) ? data : [data]).flatMap((d) => ((d as { "@graph"?: unknown[] })?.["@graph"] ?? [d]) as Record<string, unknown>[]);
    for (const n of nodes) {
      if (!n || !String(n["@type"] ?? "").includes("Product")) continue;
      const specs: Spec[] = [];
      for (const ap of (n.additionalProperty as { name?: string; value?: unknown }[] | undefined) ?? []) if (ap?.name) addSpec(specs, ap.name, ap.value);
      if (n.color) addSpec(specs, "Cor", n.color);
      if (n.material) addSpec(specs, "Material", n.material);
      if (n.mpn) addSpec(specs, "Código do fabricante", n.mpn);
      const w = n.weight as { value?: unknown; unitCode?: string } | undefined;
      if (w?.value) addSpec(specs, "Peso", `${w.value}${w.unitCode ? ` ${w.unitCode}` : ""}`);
      return { specs, source: "jsonld", desc: strip(String(n.description ?? "")).slice(0, 2000) };
    }
  }
  return null;
}

async function fetchSpecs(url: string): Promise<Result> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const v = await vtex(u).catch(() => null);
  if (v && (v.specs.length || v.desc)) return v;
  return jsonld(url).catch(() => null);
}

// 1. Produtos da seleção + a oferta de uma loja que deixa ler (prefere a loja que pôs o produto na seleção)
type Row = { id: string; offers: { url: string; stores: { slug: string } | null }[]; product_content: { specs_at: string | null } | null };
const todo: { id: string; url: string; store: string }[] = [];
const cutoff = Date.now() - 60 * 86_400_000;
for (let from = 0; ; from += 1000) {
  const { data, error } = await db
    .from("products")
    .select("id, offers(url, stores(slug)), product_content(specs_at)")
    .eq("seo_index", true)
    .order("id")
    .range(from, from + 999);
  if (error) throw new Error(error.message);
  for (const p of (data ?? []) as unknown as Row[]) {
    const at = p.product_content?.specs_at;
    if (!ALL && at && Date.parse(at) > cutoff) continue;
    const o = p.offers.find((x) => x.stores && !BLOCKED.has(x.stores.slug) && (!ONLY_STORE || x.stores.slug === ONLY_STORE));
    if (o) todo.push({ id: p.id, url: o.url, store: o.stores!.slug });
  }
  if ((data ?? []).length < 1000) break;
}
const list = todo.slice(0, LIMIT);
console.log(`${list.length} produtos para buscar a ficha (${todo.length} pendentes)`);

// 2. Busca por loja em paralelo (2 por loja de cada vez, com pausa), grava em lotes de 50
const byStore = new Map<string, typeof list>();
for (const t of list) byStore.set(t.store, [...(byStore.get(t.store) ?? []), t]);
const pending: Record<string, unknown>[] = [];
const stats = new Map<string, { ok: number; vazio: number }>();
async function flush(force = false) {
  while (pending.length >= 50 || (force && pending.length)) {
    const batch = pending.splice(0, 50);
    if (DRY) continue;
    const { error } = await db.from("product_content").upsert(batch, { onConflict: "product_id" });
    if (error) console.error("gravar:", error.message);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
await Promise.all(
  [...byStore].map(async ([store, items]) => {
    const st = { ok: 0, vazio: 0 };
    stats.set(store, st);
    for (let i = 0; i < items.length; i += 2) {
      await Promise.all(
        items.slice(i, i + 2).map(async (t) => {
          const r = await fetchSpecs(t.url);
          if (r && (r.specs.length || r.desc)) st.ok++;
          else st.vazio++;
          // sem ficha também marca a data, para não tentar de novo todo dia
          pending.push({ product_id: t.id, specs: r?.specs ?? [], specs_source: r?.source ?? null, store_desc: r?.desc || null, specs_at: new Date().toISOString() });
        }),
      );
      await flush();
      await sleep(400);
    }
  }),
);
await flush(true);
for (const [s, v] of stats) console.log(`${s.padEnd(20)} com ficha ${v.ok}, sem ${v.vazio}`);
