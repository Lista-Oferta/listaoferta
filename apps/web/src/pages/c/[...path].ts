import type { APIRoute } from "astro";

/** Endereços antigos /c/{categoria}[/{sub}] → /{categoria}[/{sub}] (301, preserva a query). */
export const GET: APIRoute = ({ params, url }) => {
  const path = (params.path ?? "").replace(/^\/+|\/+$/g, "");
  return new Response(null, {
    status: 301,
    headers: { Location: `/${path}${url.search}`, "Cache-Control": "public, max-age=86400" },
  });
};
