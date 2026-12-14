import { defineMiddleware } from "astro:middleware";
import { waitUntil } from "cloudflare:workers";
import { AI_CRAWLERS, AI_CRAWLER_BLOCKED, AI_CRAWLER_PRODUCTS, HEAVY_BOTS } from "./lib/bots";
import { seoSlugs } from "./lib/seo-products";

/** Endereço oficial do site. O domínio sem www redireciona (301) para cá, preservando caminho e query. */
const CANONICAL_HOST = "www.listaoferta.com.br";
const REDIRECT_HOSTS = new Set(["listaoferta.com.br"]);

const BOT_RE = /bot|crawl|spider|slurp|claude|gptbot|chatgpt|perplexity|semrush|ahrefs|mj12|dotbot|bytespider|petal|yandex|baidu|applebot|facebookexternalhit|meta-external|ccbot|dataforseo|barkrowler|serpstat|headless/i;
const BOT_PARAMS = new Set(["pagina", "q", "ordem"]);
/** Robôs de SEO/raspagem que só consomem o banco e não trazem visitas: bloqueados no site todo (também no robots.txt). */
const HEAVY_RE = new RegExp(HEAVY_BOTS.join("|"), "i");
const AI_RE = new RegExp(AI_CRAWLERS.join("|"), "i");

function isBotFilterCrawl(req: Request, url: URL) {
  if (!url.search) return false;
  if (!BOT_RE.test(req.headers.get("user-agent") ?? "")) return false;
  for (const k of url.searchParams.keys()) {
    if (!BOT_PARAMS.has(k) && !/^(utm_|gclid$|fbclid$)/.test(k)) return true;
  }
  return Number(url.searchParams.get("pagina") ?? 1) > 20;
}

/**
 * Rotas que nunca vão para o cache (redirecionamento de afiliado grava cliques).
 * Exceção: as rotas públicas do app (/api/app/home, busca, cupons, jogos/ofertas) usam o cache de borda,
 * para o app não gerar consultas ao banco a cada abertura. Login e conta (/api/app/auth, /api/app/eu) nunca.
 */
const NO_CACHE = [/^\/go\//, /^\/api\/(?!app\/(home|busca|cupons|jogos\/ofertas|menu|produto|produtos|sugestoes)$)/, /^\/alerta\//];

/**
 * Cabeçalhos de segurança em todas as respostas.
 * CSP: scripts e estilos só do próprio site (inline permitido: o Astro embute scripts pequenos e as
 * imagens usam onerror); imagens de qualquer HTTPS (CDNs das lojas); nada de iframes de terceiros.
 */
const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Content-Security-Policy": [
    "default-src 'self'",
    // Google Tag Manager + GA4 (só carregam com consentimento: components/Analytics.astro) e o modo "Visualizar" do GTM
    // + Cloudflare Web Analytics (sem cookies, injetado pela Cloudflare) + Meta Pixel (só com consentimento de Marketing)
    "script-src 'self' 'unsafe-inline' https://*.googletagmanager.com https://tagmanager.google.com https://static.cloudflareinsights.com https://connect.facebook.net",
    "style-src 'self' 'unsafe-inline' https://tagmanager.google.com https://fonts.googleapis.com",
    "img-src 'self' data: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://cloudflareinsights.com https://connect.facebook.net https://www.facebook.com",
    // Meta Pixel: evento com URL longa (página de produto) vai por formulário POST num iframe para www.facebook.com/tr
    "frame-src https://*.googletagmanager.com https://www.facebook.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self' https://www.facebook.com",
    "object-src 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
};

function secure(res: Response): Response {
  let out = res;
  try {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  } catch {
    // cabeçalhos imutáveis (ex.: Response.redirect): copia a resposta
    out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
  }
  return out;
}

/** Quanto tempo uma cópia vencida ainda pode ser entregue (banco lento ou fora do ar). */
const STALE_TTL = 2 * 86400;
/** Quanto esperar pela página nova antes de entregar a cópia vencida. */
const STALE_WAIT_MS = 2500;

function isCacheable(res: Response) {
  return res.status === 200 && /s-maxage=\d+/.test(res.headers.get("Cache-Control") ?? "") && !res.headers.has("Set-Cookie");
}
/** Guarda por s-maxage + STALE_TTL; X-Fresh-Until marca até quando a cópia é "fresca". */
async function store(cache: Cache, key: Request, res: Response) {
  const cc = res.headers.get("Cache-Control") ?? "";
  const fresh = Number(/s-maxage=(\d+)/.exec(cc)?.[1] ?? 0);
  const copy = new Response(res.body, res);
  copy.headers.set("X-Orig-Cache-Control", cc);
  copy.headers.set("X-Fresh-Until", String(Date.now() + fresh * 1000));
  copy.headers.set("Cache-Control", `public, s-maxage=${fresh + STALE_TTL}`);
  await cache.put(key, copy).catch(() => undefined);
}
function fromCache(hit: Response, state: "HIT" | "STALE") {
  const res = new Response(hit.body, hit);
  res.headers.set("Cache-Control", hit.headers.get("X-Orig-Cache-Control") ?? "public, max-age=60");
  res.headers.delete("X-Orig-Cache-Control");
  res.headers.delete("X-Fresh-Until");
  res.headers.set("X-Cache", state);
  return res;
}

/**
 * Cache de borda (Cloudflare Cache API) para páginas GET.
 * Respeita o s-maxage que cada página define em Cache-Control; sem s-maxage, não guarda.
 * Ignora parâmetros de rastreamento (utm_*, gclid, fbclid) na chave do cache.
 */
export const onRequest = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);

  if (REDIRECT_HOSTS.has(url.hostname)) {
    url.hostname = CANONICAL_HOST;
    url.protocol = "https:";
    url.port = "";
    return secure(Response.redirect(url.toString(), 301));
  }

  // Endereço com barra no fim (/moda/) ou /index.html: 301 para o canônico
  if (url.pathname.length > 1 && (url.pathname.endsWith("/") || url.pathname.endsWith("/index.html"))) {
    url.pathname = url.pathname.replace(/\/index\.html$/, "").replace(/\/+$/, "") || "/";
    return secure(Response.redirect(url.toString(), 301));
  }

  // Robôs não navegam por combinações de filtros: são infinitas, ficam fora do cache e derrubaram o banco (30/11/2026).
  // Para eles, só página, busca e ordenação (até a página 20). Pessoas não são afetadas. Ver também /robots.txt.
  if (HEAVY_RE.test(context.request.headers.get("user-agent") ?? "") && !url.pathname.startsWith("/robots.txt")) {
    return secure(new Response("Acesso de robôs de SEO não permitido.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } }));
  }
  // Robôs de IA que varrem o site: sem busca e só os produtos da seleção de SEO (lista em memória, sem tocar no banco por visita)
  if (AI_RE.test(context.request.headers.get("user-agent") ?? "")) {
    let blocked = AI_CRAWLER_BLOCKED.some((p) => url.pathname.startsWith(p));
    if (!blocked && url.pathname.startsWith(AI_CRAWLER_PRODUCTS)) {
      const slugs = await seoSlugs();
      blocked = !slugs?.has(decodeURIComponent(url.pathname.slice(AI_CRAWLER_PRODUCTS.length)));
    }
    if (blocked) {
      return secure(new Response("Página não disponível para robôs de IA. Veja as categorias, as lojas e o blog.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Robots-Tag": "noindex, nofollow" } }));
    }
  }
  if (context.request.method === "GET" && isBotFilterCrawl(context.request, url)) {
    // Em vez de 403 (o Google marca como erro e perde confiança no site), 301 para a mesma página sem os filtros:
    // ele consolida o sinal na página canônica e não toca no banco. /cupons?loja=x tem página própria: /loja/x.
    const loja = url.pathname === "/cupons" ? url.searchParams.get("loja") : null;
    const to = new URL(url.toString());
    if (loja && /^[a-z0-9-]+$/.test(loja)) {
      to.pathname = `/loja/${loja}`;
      to.search = "";
    } else {
      for (const k of [...to.searchParams.keys()]) if (!BOT_PARAMS.has(k)) to.searchParams.delete(k);
      if (Number(to.searchParams.get("pagina") ?? 1) > 20) to.searchParams.delete("pagina");
    }
    const res = new Response(null, { status: 301, headers: { Location: to.pathname + to.search, "Cache-Control": "public, max-age=86400" } });
    return secure(res);
  }

  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheable =
    cache && context.request.method === "GET" && url.hostname === CANONICAL_HOST && !NO_CACHE.some((r) => r.test(url.pathname));
  if (!cacheable) return secure(await next());

  const keyUrl = new URL(url);
  for (const k of [...keyUrl.searchParams.keys()]) {
    if (/^(utm_|gclid$|fbclid$|mc_)/.test(k)) keyUrl.searchParams.delete(k);
  }
  keyUrl.hash = "";
  keyUrl.searchParams.set("__v", __BUILD_ID__);
  const key = new Request(keyUrl.toString(), { method: "GET" });

  const hit = await cache.match(key);
  const freshUntil = Number(hit?.headers.get("X-Fresh-Until") ?? 0);
  if (hit && Date.now() < freshUntil) return secure(fromCache(hit, "HIT"));

  // Sem cópia fresca: gera a página. Se houver cópia vencida e o banco demorar (ou falhar),
  // entrega a cópia vencida e termina de gerar em segundo plano para a próxima visita.
  const render = next().then((res) => {
    if (isCacheable(res)) waitUntil(store(cache, key, res.clone()));
    return res;
  });
  if (hit) {
    const timer = new Promise<"timeout">((r) => setTimeout(() => r("timeout"), STALE_WAIT_MS));
    const first = await Promise.race([render.catch(() => "error" as const), timer]);
    if (first === "timeout" || first === "error" || first.status >= 500) {
      waitUntil(render.then(() => undefined, () => undefined));
      return secure(fromCache(hit, "STALE"));
    }
    first.headers.set("X-Cache", "MISS");
    return secure(first);
  }
  const res = await render;
  res.headers.set("X-Cache", "MISS");
  return secure(res);
});
