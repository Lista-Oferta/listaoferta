import type { APIRoute } from "astro";
import { categoryUrl, getCategory } from "../../lib/catalog";

/**
 * Endereços antigos /c/{categoria}[/{sub}] → endereço atual da categoria, num 301 só (sem cadeia:
 * /c/acessorios-celular ia para /acessorios-celular e depois para /celulares/acessorios-celular).
 * Preserva a query. Categoria desconhecida: /{caminho} (o [...path] resolve).
 */
export const GET: APIRoute = async ({ params, url }) => {
  const path = (params.path ?? "").replace(/^\/+|\/+$/g, "");
  const slug = path.split("/").pop() ?? "";
  let to = `/${path}`;
  try {
    const cat = slug ? await getCategory(slug) : null;
    if (cat) to = categoryUrl(cat);
  } catch {
    /* sem banco: mantém o caminho */
  }
  return new Response(null, {
    status: 301,
    headers: { Location: `${to}${url.search}`, "Cache-Control": "public, max-age=86400" },
  });
};
