import type { APIRoute } from "astro";
import { suggest } from "../../lib/search";

export const GET: APIRoute = async ({ url }) => {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  try {
    const hits = await suggest(q);
    return Response.json(hits, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
    });
  } catch (e) {
    console.error("[suggest]", e);
    return Response.json([], { status: 200 });
  }
};
