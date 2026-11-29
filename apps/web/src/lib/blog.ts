import { getCollection, type CollectionEntry } from "astro:content";

export type Post = CollectionEntry<"blog">;

export const BLOG_CATEGORIES: Record<Post["data"]["category"], { name: string; description: string }> = {
  guias: { name: "Guias de compra", description: "Qual comprar, o que observar e as melhores opções por faixa de preço." },
  comparativos: { name: "Comparativos", description: "Produto contra produto: especificações e preços lado a lado." },
  cupons: { name: "Cupons e lojas", description: "Como usar cupons de desconto e economizar em cada loja." },
  datas: { name: "Datas e promoções", description: "Black Friday, Natal, Dia das Mães e outras datas para comprar mais barato." },
};

/** Posts publicados, do mais novo para o mais antigo. */
export async function getPosts(): Promise<Post[]> {
  const all = await getCollection("blog", (p) => !p.data.draft && p.data.date <= new Date());
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export const postUrl = (p: Post) => `/blog/${p.id}`;

export const formatDate = (d: Date) =>
  d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });

/** Tempo de leitura aproximado (200 palavras/min). */
export function readingMinutes(body: string | undefined) {
  const words = (body ?? "").replace(/<[^>]+>|[#*_`>{}[\]()]/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
