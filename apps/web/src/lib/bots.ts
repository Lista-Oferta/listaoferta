/** Robôs de SEO/raspagem bloqueados no site todo (middleware + robots.txt): só consomem o banco, não trazem visitas. */
export const HEAVY_BOTS = ["AhrefsBot", "SemrushBot", "MJ12bot", "DotBot", "Bytespider", "PetalBot", "DataForSeoBot", "Barkrowler", "serpstatbot", "BLEXBot", "AwarioBot", "ImagesiftBot", "Amazonbot"];

/**
 * Robôs de IA que varrem o site (índice/treino): podem ler home, categorias, blog, cupons e lojas,
 * mas não as ~100 mil páginas de produto nem a busca (pesam no banco). Robôs que abrem uma página
 * na hora a pedido de alguém (ChatGPT-User, Claude-User, Perplexity-User) não estão aqui: leem tudo.
 */
export const AI_CRAWLERS = [
  "GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "anthropic-ai", "PerplexityBot", "CCBot",
  "meta-externalagent", "FacebookBot", "cohere-ai", "Diffbot", "YouBot", "Timpibot", "Applebot-Extended",
];
export const AI_CRAWLER_BLOCKED = ["/produto/", "/busca"];
