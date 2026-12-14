/** Robôs de SEO/raspagem bloqueados no site todo (middleware + robots.txt): só consomem o banco, não trazem visitas. */
export const HEAVY_BOTS = ["AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "Bytespider", "PetalBot", "DataForSeoBot", "Barkrowler", "serpstatbot", "BLEXBot", "AwarioBot", "ImagesiftBot", "Amazonbot"];

/**
 * Robôs de IA que varrem o site (índice/treino): podem ler home, categorias, blog, cupons, lojas e os produtos
 * da seleção de SEO (~500 mais desejados por loja foco + vendidos em 2+ lojas; docs/seo-produtos.md).
 * Os outros produtos e a busca ficam fechados para eles (pesam no banco): o middleware responde 403 sem consultar. Robôs que abrem uma página
 * na hora a pedido de alguém (ChatGPT-User, Claude-User, Perplexity-User) não estão aqui: leem tudo.
 */
export const AI_CRAWLERS = [
  "GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "anthropic-ai", "PerplexityBot", "CCBot",
  "meta-externalagent", "FacebookBot", "cohere-ai", "Diffbot", "YouBot", "Timpibot", "Applebot-Extended",
];
export const AI_CRAWLER_BLOCKED = ["/busca"];
/** Produtos: só os da seleção de SEO (lib/seo-products.ts). */
export const AI_CRAWLER_PRODUCTS = "/produto/";
