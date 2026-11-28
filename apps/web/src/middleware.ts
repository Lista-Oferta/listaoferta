import { defineMiddleware } from "astro:middleware";

/** Endereço oficial do site. O domínio sem www redireciona (301) para cá, preservando caminho e query. */
const CANONICAL_HOST = "www.listaoferta.com.br";
const REDIRECT_HOSTS = new Set(["listaoferta.com.br"]);

export const onRequest = defineMiddleware((context, next) => {
  const url = new URL(context.request.url);
  if (REDIRECT_HOSTS.has(url.hostname)) {
    url.hostname = CANONICAL_HOST;
    url.protocol = "https:";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  }
  return next();
});
