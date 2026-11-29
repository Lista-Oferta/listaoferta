import { defineMiddleware } from "astro:middleware";
import { waitUntil } from "cloudflare:workers";

/** Endereço oficial do site. O domínio sem www redireciona (301) para cá, preservando caminho e query. */
const CANONICAL_HOST = "www.listaoferta.com.br";
const REDIRECT_HOSTS = new Set(["listaoferta.com.br"]);

/** Rotas que nunca vão para o cache (redirecionamento de afiliado grava cliques). */
const NO_CACHE = [/^\/go\//];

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
    return Response.redirect(url.toString(), 301);
  }

  const cache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheable =
    cache && context.request.method === "GET" && url.hostname === CANONICAL_HOST && !NO_CACHE.some((r) => r.test(url.pathname));
  if (!cacheable) return next();

  const keyUrl = new URL(url);
  for (const k of [...keyUrl.searchParams.keys()]) {
    if (/^(utm_|gclid$|fbclid$|mc_)/.test(k)) keyUrl.searchParams.delete(k);
  }
  keyUrl.hash = "";
  keyUrl.searchParams.set("__v", __BUILD_ID__);
  const key = new Request(keyUrl.toString(), { method: "GET" });

  const hit = await cache.match(key);
  if (hit) {
    const res = new Response(hit.body, hit);
    res.headers.set("X-Cache", "HIT");
    return res;
  }

  const res = await next();
  const cc = res.headers.get("Cache-Control") ?? "";
  if (res.status === 200 && /s-maxage=\d+/.test(cc) && !res.headers.has("Set-Cookie")) {
    const copy = res.clone();
    waitUntil(cache.put(key, copy).catch(() => undefined));
  }
  res.headers.set("X-Cache", "MISS");
  return res;
});
