import type { APIRoute } from "astro";
import { publicDb, serviceDb } from "../../lib/db";

/** Sugestões da busca (RPC search_suggest): termos, categorias, marcas, lojas e produtos. */
export const GET: APIRoute = async ({ url }) => {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return Response.json({});
  try {
    const db = serviceDb() ?? publicDb();
    if (!db) return Response.json({});
    const { data, error } = await db.rpc("search_suggest", { p_q: q } as never);
    if (error) throw new Error(error.message || error.code);
    return Response.json(data ?? {}, { headers: { "Cache-Control": "public, max-age=300, s-maxage=1800" } });
  } catch (e) {
    console.error("[suggest]", e);
    return Response.json({}, { status: 200 });
  }
};
