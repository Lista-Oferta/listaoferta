import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { getCategories } from "../../../../lib/catalog";
import { countWords, parseBlogBody, slugify } from "../../../../lib/blog-md";
import { serviceDb } from "../../../../lib/db";
import { feedAuthorized } from "../../../../lib/security";

/**
 * Blog automático (Studio). Exige FEED_TOKEN.
 *  GET  /api/feed/blog  → palavras-chave já usadas, categorias com produtos (para sugerir assuntos) e últimos posts
 *  POST /api/feed/blog  → cria o post (valida as regras de SEO abaixo; 422 com o motivo se não passar)
 * Regras: H1 20–110, <title> 30–60, description 110–160, mín. 1.200 palavras, ≥ 4 H2, palavra-chave inédita
 * e presente no H1, no title, na description e no 1º parágrafo; ≥ 1 bloco de produtos; FAQ com ≥ 3 perguntas.
 */
const no = (error: string, status = 422) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const BLOCKED_ROOTS = new Set(["saude", "bebidas-alimentos"]);
const MIN_WORDS = 1200;

async function usedKeywords() {
  const db = serviceDb();
  const { data } = db ? await db.from("blog_posts" as never).select("keyword, slug, title, status, word_count, publish_at, cover, category").order("created_at", { ascending: false }).limit(2000) : { data: [] };
  const rows = (data ?? []) as { keyword: string; slug: string; title: string; status: string; word_count: number; publish_at: string; cover: string | null; category: string }[];
  const files = await getCollection("blog");
  const mdx = files.map((f) => ({ keyword: f.data.tags[0] ?? f.id.replace(/-/g, " "), slug: f.id, title: f.data.title }));
  return { rows, keywords: [...rows.map((r) => r.keyword), ...mdx.map((m) => m.keyword)], titles: [...rows.map((r) => r.title), ...mdx.map((m) => m.title)], slugs: new Set([...rows.map((r) => r.slug), ...mdx.map((m) => m.slug)]) };
}

export const GET: APIRoute = async ({ request }) => {
  if (!(await feedAuthorized(request))) return no("Não autorizado", 401);
  const [{ rows, keywords, titles }, cats] = await Promise.all([usedKeywords(), getCategories()]);
  const byId = new Map(cats.map((c) => [c.id, c]));
  const root = (c: (typeof cats)[number]) => {
    let x = c;
    while (x.parent_id && byId.get(x.parent_id)) x = byId.get(x.parent_id)!;
    return x;
  };
  const categories = cats
    .filter((c) => c.parent_id !== null && c.products >= 30 && !BLOCKED_ROOTS.has(root(c).slug))
    .sort((a, b) => b.products - a.products)
    .slice(0, 80)
    .map((c) => ({ slug: c.slug, path: c.path, name: c.name, products: c.products, root: root(c).name }));
  return Response.json({ keywords, titles, categories, posts: rows.slice(0, 60) }, { headers: { "Cache-Control": "no-store" } });
};

interface Input {
  slug?: string;
  title: string;
  seoTitle: string;
  description: string;
  keyword: string;
  keywords?: string[];
  category: string;
  cover?: string;
  coverAlt?: string;
  coverCredit?: string;
  coverCreditUrl?: string;
  tags?: string[];
  relatedCategory?: string;
  body: string;
  faq?: { q: string; a: string }[];
  publishAt?: string;
  status?: "rascunho" | "publicado";
}

/** Confere as regras de SEO; devolve o motivo do primeiro problema ou null. */
function seoProblem(p: Input, used: string[]): string | null {
  const len = (s: string | undefined) => (s ?? "").trim().length;
  if (len(p.title) < 20 || len(p.title) > 110) return `H1 com ${len(p.title)} caracteres (20–110)`;
  if (len(p.seoTitle) < 30 || len(p.seoTitle) > 60) return `title com ${len(p.seoTitle)} caracteres (30–60)`;
  if (len(p.description) < 110 || len(p.description) > 160) return `description com ${len(p.description)} caracteres (110–160)`;
  if (!["guias", "comparativos", "cupons", "datas"].includes(p.category)) return "categoria inválida";
  const kw = norm(p.keyword ?? "");
  if (kw.split(" ").length < 2) return "palavra-chave curta demais (use 2+ palavras)";
  if (used.some((u) => norm(u) === kw)) return `palavra-chave já usada: ${p.keyword}`;
  for (const [name, text] of [["H1", p.title], ["title", p.seoTitle], ["description", p.description]] as const) {
    if (!norm(text).includes(kw)) return `a palavra-chave "${p.keyword}" não está no ${name}`;
  }
  const words = countWords(p.body ?? "");
  if (words < MIN_WORDS) return `texto com ${words} palavras (mínimo ${MIN_WORDS})`;
  const { blocks, headings } = parseBlogBody(p.body);
  if (headings.filter((h) => h.depth === 2).length < 4) return "menos de 4 subtítulos H2";
  const firstHtml = blocks.find((b) => b.kind === "html") as { html: string } | undefined;
  const firstPara = firstHtml?.html.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? "";
  if (!norm(firstPara.replace(/<[^>]+>/g, " ")).includes(kw)) return "a palavra-chave não aparece no 1º parágrafo";
  if (!blocks.some((b) => b.kind === "ofertas" || b.kind === "barato-e-completo" || b.kind === "produtos")) return "sem bloco de produtos";
  if (p.category !== "cupons" && !blocks.some((b) => b.kind === "barato-e-completo")) return "falta o bloco barato-e-completo (regra do blog)";
  if ((p.faq ?? []).filter((f) => len(f.q) > 5 && len(f.a) > 20).length < 3) return "FAQ com menos de 3 perguntas";
  if (p.cover && !/^https:\/\//.test(p.cover)) return "imagem de capa inválida";
  return null;
}

export const POST: APIRoute = async ({ request }) => {
  if (!(await feedAuthorized(request))) return no("Não autorizado", 401);
  const db = serviceDb();
  if (!db) return no("Banco indisponível", 503);
  const p = (await request.json().catch(() => null)) as Input | null;
  if (!p) return no("JSON inválido", 400);
  const { keywords, slugs } = await usedKeywords();
  const problem = seoProblem(p, keywords);
  if (problem) return no(problem);
  let slug = slugify(p.slug || p.keyword);
  if (!slug) return no("slug inválido");
  if (slugs.has(slug)) slug = `${slug}-${new Date().getFullYear()}`;
  if (slugs.has(slug)) return no(`slug já existe: ${slug}`);
  const row = {
    slug,
    title: p.title.trim(),
    seo_title: p.seoTitle.trim(),
    description: p.description.trim(),
    keyword: p.keyword.trim().toLowerCase(),
    keywords: (p.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 10),
    category: p.category,
    cover: p.cover ?? null,
    cover_alt: p.coverAlt?.slice(0, 200) ?? null,
    cover_credit: p.coverCredit?.slice(0, 120) ?? null,
    cover_credit_url: p.coverCreditUrl && /^https:\/\//.test(p.coverCreditUrl) ? p.coverCreditUrl : null,
    tags: (p.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8),
    related_category: p.relatedCategory && /^[a-z0-9/-]{2,120}$/.test(p.relatedCategory) ? p.relatedCategory : null,
    body: p.body,
    faq: (p.faq ?? []).slice(0, 8),
    word_count: countWords(p.body),
    status: p.status === "rascunho" ? "rascunho" : "publicado",
    publish_at: p.publishAt && !Number.isNaN(Date.parse(p.publishAt)) ? new Date(p.publishAt).toISOString() : new Date().toISOString(),
    origin: "auto",
  };
  const { error } = await db.from("blog_posts" as never).insert(row as never);
  if (error) return no(error.message, 500);
  return Response.json({ ok: true, slug, url: `/blog/${slug}`, words: row.word_count }, { headers: { "Cache-Control": "no-store" } });
};
