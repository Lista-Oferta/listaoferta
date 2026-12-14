/**
 * Texto próprio dos produtos da seleção de SEO (products.seo_index; docs/seo-produtos.md), em pacotes.
 *
 *   export: grava pacotes JSONL com os fatos de cada produto (nome, marca, categoria, ficha, texto da loja como fonte)
 *           só de quem ainda não tem texto (product_content.body vazio).
 *           --size=100 (produtos por pacote) --limit=N --out=pasta
 *   import: lê arquivos JSON { "<product_id>": { summary, body, highlights, faq, name? } }, valida e grava.
 *           --by=claude-sessao (quem escreveu) --dry-run
 *
 * Regras do texto (validadas no import):
 *   - body: 2 a 3 parágrafos, 90 a 260 palavras, pt-BR, sem preço em R$ nem "promoção"/"desconto" (o preço
 *     aparece no parágrafo automático da página, que muda sozinho), sem inventar o que não está nos fatos
 *   - summary: 60 a 150 caracteres (entra na meta description depois do preço)
 *   - highlights: 3 a 6 itens curtos; faq: 2 a 4 perguntas sobre o produto (não sobre preço/loja)
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Uso: pnpm --filter @listaoferta/ingest seo:content -- export --size=100 --out=../../tmp/seo
 *      pnpm --filter @listaoferta/ingest seo:content -- import ../../tmp/seo/saida-001.json
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServiceClient } from "@listaoferta/db";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const cmd = process.argv[2];
const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));

type Spec = { n: string; v: string };
type Row = {
  id: string;
  title: string;
  attrs: Record<string, unknown> | null;
  min_price: number | null;
  brands: { name: string } | null;
  categories: { name: string } | null;
  offers: { stores: { name: string } | null }[];
  product_content: { specs: Spec[] | null; store_desc: string | null; body: string | null } | null;
};

if (cmd === "export") {
  const size = Number(arg("size") ?? 100);
  const limit = Number(arg("limit") ?? 0) || Infinity;
  const out = arg("out") ?? "seo-pacotes";
  mkdirSync(out, { recursive: true });
  const rows: Row[] = [];
  for (let from = 0; rows.length < limit; from += 1000) {
    // product_content!left: produtos sem linha também entram
    const { data, error } = await db
      .from("products")
      .select("id, title, attrs, min_price, brands(name), categories!category_id(name), offers(stores(name)), product_content(specs, store_desc, body)")
      .eq("seo_index", true)
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as unknown as Row[]) if (!r.product_content?.body) rows.push(r);
    if ((data ?? []).length < 1000) break;
  }
  const list = rows.slice(0, limit);
  let n = 0;
  for (let i = 0; i < list.length; i += size) {
    const lines = list.slice(i, i + size).map((r) => {
      const attrs = Object.entries(r.attrs ?? {}).filter(([k]) => k !== "marca").map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`);
      const marca = (Array.isArray(r.attrs?.marca) ? (r.attrs!.marca as string[])[0] : (r.attrs?.marca as string | undefined)) ?? r.brands?.name ?? null;
      return JSON.stringify({
        id: r.id,
        titulo: r.title,
        marca,
        categoria: r.categories?.name ?? null,
        faixa: r.min_price ? (r.min_price < 100 ? "até R$ 100" : r.min_price < 500 ? "R$ 100–500" : r.min_price < 2000 ? "R$ 500–2.000" : "acima de R$ 2.000") : null,
        lojas: [...new Set(r.offers.map((o) => o.stores?.name).filter(Boolean))],
        ficha: (r.product_content?.specs ?? []).slice(0, 20).map((s) => `${s.n}: ${s.v}`).concat(attrs).slice(0, 24),
        fonte: (r.product_content?.store_desc ?? "").slice(0, 900) || null,
      });
    });
    n++;
    writeFileSync(join(out, `pacote-${String(n).padStart(3, "0")}.jsonl`), lines.join("\n") + "\n");
  }
  console.log(`${list.length} produtos sem texto → ${n} pacotes de até ${size} em ${out}`);
} else if (cmd === "import") {
  const files = process.argv.slice(3).filter((a) => !a.startsWith("--"));
  const by = arg("by") ?? "claude-sessao";
  const dry = process.argv.includes("--dry-run");
  const words = (s: string) => s.trim().split(/\s+/).length;
  const BAD = /R\$\s?\d|\bpromo[cç][aã]o\b|\bdesconto\b|\bfrete\b|\bmelhor pre[cç]o\b|\bcupom\b/i;
  let ok = 0;
  const problems: string[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const f of files) {
    const data = JSON.parse(readFileSync(f, "utf8")) as Record<string, { summary?: string; body?: string; highlights?: string[]; faq?: { q: string; a: string }[]; name?: string }>;
    for (const [id, c] of Object.entries(data)) {
      const err: string[] = [];
      const body = (c.body ?? "").trim();
      const w = words(body);
      if (w < 90 || w > 260) err.push(`body com ${w} palavras`);
      if (BAD.test(body) || BAD.test(c.summary ?? "")) err.push("fala de preço/desconto/frete/cupom");
      const sum = (c.summary ?? "").trim();
      if (sum.length < 60 || sum.length > 150) err.push(`summary com ${sum.length} caracteres`);
      const hl = (c.highlights ?? []).map((h) => h.trim()).filter(Boolean);
      if (hl.length < 3 || hl.length > 6 || hl.some((h) => h.length > 90)) err.push("highlights fora do padrão");
      const faq = (c.faq ?? []).filter((x) => x?.q && x?.a);
      if (faq.length < 2 || faq.length > 4) err.push("faq fora do padrão");
      if (err.length) {
        problems.push(`${id}: ${err.join(", ")}`);
        continue;
      }
      ok++;
      rows.push({ product_id: id, summary: sum, body, highlights: hl, faq, name: c.name?.trim() || null, content_at: new Date().toISOString(), content_by: by });
    }
  }
  if (!dry)
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await db.from("product_content").upsert(rows.slice(i, i + 100), { onConflict: "product_id" });
      if (error) throw new Error(error.message);
    }
  console.log(`${ok} textos ${dry ? "válidos (sem gravar)" : "gravados"}; ${problems.length} recusados`);
  for (const p of problems.slice(0, 30)) console.log("  - " + p);
} else {
  console.log("uso: seo-content.ts export|import ...");
}
