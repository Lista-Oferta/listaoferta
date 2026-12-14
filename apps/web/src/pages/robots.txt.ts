import type { APIRoute } from "astro";
import { ATTR_KEYS } from "../lib/search";
import { AI_CRAWLERS, AI_CRAWLER_BLOCKED, HEAVY_BOTS } from "../lib/bots";

/**
 * robots.txt: robôs não percorrem combinações de filtros (são infinitas e pesam no banco).
 * As páginas filtradas já são noindex; aqui evitamos que sejam sequer visitadas. O middleware bloqueia quem não respeita.
 */
const FILTER_PARAMS = ["preco_min", "preco_max", "desconto_min", "com_cupom", "loja", "categoria", ...ATTR_KEYS];

export const GET: APIRoute = ({ site }) => {
  const common = [
    "Disallow: /go/",
    "Disallow: /api/",
    "Disallow: /partials/",
    "Disallow: /alerta/",
    ...[...new Set(FILTER_PARAMS)].flatMap((p) => [`Disallow: /*?${p}=`, `Disallow: /*&${p}=`]),
  ];
  const lines = [
    "User-agent: *",
    ...common,
    "",
    // IA: lê home, categorias, blog, cupons, lojas e os produtos do sitemap (seleção de SEO); busca fechada.
    // Produto fora da seleção leva 403 no middleware (robots.txt não tem como listar 10 mil endereços).
    ...AI_CRAWLERS.map((b) => `User-agent: ${b}`),
    ...AI_CRAWLER_BLOCKED.map((p) => `Disallow: ${p}`),
    ...common,
    "",
    ...HEAVY_BOTS.flatMap((b) => [`User-agent: ${b}`, "Disallow: /", ""]),
    `Sitemap: ${new URL("/sitemap.xml", site).href}`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
};
