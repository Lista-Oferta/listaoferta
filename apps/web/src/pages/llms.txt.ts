import type { APIRoute } from "astro";
import { categoryUrl, getMenuCategories } from "../lib/catalog";
import { curateMenu, getFeaturedBrands } from "../lib/menu";

/**
 * /llms.txt: guia do site para IAs (ChatGPT, Claude, Perplexity...). Aponta as páginas que elas podem ler:
 * categorias, lojas, cupons, blog e os produtos da seleção de SEO (sitemap; docs/seo-produtos.md).
 */
export const GET: APIRoute = async ({ site }) => {
  const u = (p: string) => new URL(p, site).href;
  const cats = curateMenu(await getMenuCategories().catch(() => []));
  const lines = [
    "# ListaOferta",
    "",
    "> Comparador de preços e cupons de desconto do Brasil (pt-BR, preços em R$). Reúne lojas oficiais e grandes lojas (Samsung, KaBuM!, adidas, Centauro, Natura, O Boticário e outras): menor preço de cada produto, outras lojas que vendem o mesmo item, histórico de preço e cupons ativos. A compra é feita no site da loja; o ListaOferta ganha comissão de afiliado sem custo extra para quem compra.",
    "",
    "Preços mudam várias vezes ao dia; confira o valor na loja. Oferta válida enquanto durarem os estoques. Cupons sujeitos a disponibilidade do lote de cupons.",
    "",
    "## Principais páginas",
    `- [Início](${u("/")}): ofertas em destaque do dia e cupons`,
    `- [Cupons de desconto](${u("/cupons")}): cupons ativos por loja`,
    `- [Ofertas com cupom](${u("/ofertas-com-cupom")}): produtos com menor preço e cupom da loja`,
    `- [Marcas e lojas](${u("/marcas")})`,
    `- [Blog](${u("/blog")}): guias de compra, comparativos e listas de presentes`,
    `- [Sobre e como funciona](${u("/sobre")})`,
    `- [Produtos (sitemap)](${u("/sitemap.xml")}): seleção dos produtos mais procurados de cada loja`,
    "",
    "## Categorias",
    ...cats.map((c) => `- [${c.name}](${u(categoryUrl(c))})`),
    "",
    "## Lojas em destaque",
    ...(await getFeaturedBrands()).map((b) => `- [${b.name}](${u(`/loja/${b.slug}`)})${b.tagline ? `: ${b.tagline}` : ""}`),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=86400" } });
};
