import { getCollection, type CollectionEntry } from "astro:content";
import { publicDb } from "./db";
import { countWords } from "./blog-md";

export type BlogCategory = CollectionEntry<"blog">["data"]["category"];

export interface Faq {
  q: string;
  a: string;
}

/**
 * Post do blog, venha de um arquivo MDX (src/content/blog) ou do banco (public.blog_posts, blog automático do Studio).
 */
export interface Post {
  id: string;
  body: string;
  source: "mdx" | "db";
  entry?: CollectionEntry<"blog">;
  data: {
    title: string;
    /** <title> otimizado (até 60 caracteres); sem ele, usa o título */
    seoTitle?: string;
    description: string;
    date: Date;
    updated?: Date;
    category: BlogCategory;
    cover?: string;
    coverAlt?: string;
    coverCredit?: string;
    coverCreditUrl?: string;
    author: string;
    tags: string[];
    relatedCategory?: string;
    keyword?: string;
    keywords?: string[];
    faq?: Faq[];
    wordCount?: number;
  };
}

export const BLOG_CATEGORIES: Record<BlogCategory, { name: string; description: string }> = {
  guias: { name: "Guias de compra", description: "Guias de compra do ListaOferta: qual modelo comprar, o que observar nas especificações e as melhores opções por faixa de preço, com ofertas atualizadas." },
  comparativos: { name: "Comparativos", description: "Comparativos de produtos lado a lado: especificações, prós e contras e o menor preço de cada modelo nas lojas, para você escolher sem errar." },
  cupons: { name: "Cupons e lojas", description: "Como usar cupons de desconto em cada loja, regras dos códigos, frete grátis e dicas para pagar menos nas compras online com segurança." },
  datas: { name: "Datas e promoções", description: "Black Friday, Natal, Dia das Mães e outras datas do varejo: quando comprar, ideias de presente e como achar o menor preço com cupom." },
};

interface DbRow {
  slug: string;
  title: string;
  seo_title: string;
  description: string;
  keyword: string;
  keywords: string[] | null;
  category: BlogCategory;
  cover: string | null;
  cover_alt: string | null;
  cover_credit: string | null;
  cover_credit_url: string | null;
  tags: string[] | null;
  related_category: string | null;
  body: string;
  faq: Faq[] | null;
  word_count: number;
  publish_at: string;
  updated_at: string;
}

const DB_COLS =
  "slug, title, seo_title, description, keyword, keywords, category, cover, cover_alt, cover_credit, cover_credit_url, tags, related_category, body, faq, word_count, publish_at, updated_at";

function fromDb(r: DbRow): Post {
  const date = new Date(r.publish_at);
  const updated = new Date(r.updated_at);
  return {
    id: r.slug,
    body: r.body,
    source: "db",
    data: {
      title: r.title,
      seoTitle: r.seo_title,
      description: r.description,
      date,
      updated: updated.getTime() - date.getTime() > 86_400_000 ? updated : undefined,
      category: r.category,
      cover: r.cover ?? undefined,
      coverAlt: r.cover_alt ?? undefined,
      coverCredit: r.cover_credit ?? undefined,
      coverCreditUrl: r.cover_credit_url ?? undefined,
      author: "Equipe ListaOferta",
      tags: r.tags ?? [],
      relatedCategory: r.related_category ?? undefined,
      keyword: r.keyword,
      keywords: r.keywords ?? [],
      faq: r.faq ?? [],
      wordCount: r.word_count,
    },
  };
}

async function dbPosts(): Promise<Post[]> {
  const db = publicDb();
  if (!db) return [];
  const { data, error } = await db
    .from("blog_posts" as never)
    .select(DB_COLS)
    .eq("status", "publicado")
    .lte("publish_at", new Date().toISOString())
    .order("publish_at", { ascending: false })
    .limit(1000);
  if (error) console.error("[blog]", error.message);
  return ((data ?? []) as unknown as DbRow[]).map(fromDb);
}

/** Posts publicados (MDX + banco), do mais novo para o mais antigo. */
export async function getPosts(): Promise<Post[]> {
  const [files, rows] = await Promise.all([
    getCollection("blog", (p) => !p.data.draft && p.data.date <= new Date()),
    dbPosts().catch(() => [] as Post[]),
  ]);
  const mdx: Post[] = files.map((e) => ({ id: e.id, body: e.body ?? "", source: "mdx", entry: e, data: { ...e.data } }));
  const seen = new Set(mdx.map((p) => p.id));
  const all = [...mdx, ...rows.filter((p) => !seen.has(p.id))];
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const postUrl = (p: Post) => `/blog/${p.id}`;

export const formatDate = (d: Date) =>
  d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

/** Tempo de leitura aproximado (200 palavras/min). */
export function readingMinutes(body: string | undefined) {
  return Math.max(1, Math.round(countWords(body ?? "") / 200));
}

/** <title> dentro de 60 caracteres: usa o seoTitle; só põe "| ListaOferta" se couber. */
export function pageTitle(d: Post["data"]) {
  const base = d.seoTitle ?? d.title;
  return base.length + 14 <= 60 ? `${base} | ListaOferta` : base;
}

/** Posts que saíram do ar ou mudaram de endereço → destino (301). O resto vai para /blog. */
export const BLOG_REDIRECTS: Record<string, string> = {
  "presente-de-amigo-secreto-ate-50-reais": "/blog/ideias-presente-amigo-secreto-50",
};
