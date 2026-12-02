import type { APIRoute } from "astro";
import { serviceDb } from "../../../../lib/db";
import { feedAuthorized } from "../../../../lib/security";

/** PATCH /api/feed/blog/{slug} {status: "publicado" | "rascunho" | "descartado"} — Studio publica ou tira do ar. */
export const PATCH: APIRoute = async ({ params, request }) => {
  if (!(await feedAuthorized(request))) return Response.json({ error: "Não autorizado" }, { status: 401 });
  const db = serviceDb();
  const slug = params.slug ?? "";
  const b = (await request.json().catch(() => ({}))) as { status?: string };
  if (!db || !/^[a-z0-9-]{1,120}$/.test(slug) || !["publicado", "rascunho", "descartado"].includes(b.status ?? "")) {
    return Response.json({ error: "Pedido inválido" }, { status: 400 });
  }
  const { data, error } = await db.from("blog_posts" as never).update({ status: b.status, updated_at: new Date().toISOString() } as never).eq("slug", slug).select("slug");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data?.length) return Response.json({ error: "Post não encontrado" }, { status: 404 });
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
};
