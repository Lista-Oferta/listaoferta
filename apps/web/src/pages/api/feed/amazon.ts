import type { APIRoute } from "astro";
import { ASIN, asinFrom } from "../../../lib/amazon";
import { serviceDb } from "../../../lib/db";
import { feedAuthorized } from "../../../lib/security";

/**
 * Destaques Amazon (curadoria do Studio, sem API da Amazon). Exige FEED_TOKEN.
 *  GET    /api/feed/amazon            → lista (ativos e pausados)
 *  POST   /api/feed/amazon            → { link, title, image? }: acha o ASIN (segue só os redirecionamentos do link curto, sem ler a página)
 *  PATCH  /api/feed/amazon?asin=X     → { active?, title?, image?, position? }
 *  DELETE /api/feed/amazon?asin=X
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const AMAZON_HOST = /(^|\.)(amazon\.com\.br|amazon\.com|amzn\.to|amzn\.com|link\.amazon|amzlinks\.in|a\.co)$/i;

/** Segue os redirecionamentos do link curto (link.amazon, amzn.to) até achar o ASIN. Não baixa a página. */
async function resolveAsin(link: string): Promise<string | null> {
  let url = link.trim();
  for (let i = 0; i < 6; i++) {
    const direct = asinFrom(url);
    if (direct) return direct;
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    if (!AMAZON_HOST.test(u.hostname)) return null;
    const r = await fetch(u, { method: "HEAD", redirect: "manual" }).catch(() => null);
    const next = r?.headers.get("location");
    if (!next) return null;
    url = new URL(next, u).href;
  }
  return asinFrom(url);
}

const okImage = (s: unknown) => (typeof s === "string" && /^https:\/\/[^\s]+$/i.test(s.trim()) ? s.trim() : null);

export const GET: APIRoute = async ({ request }) => {
  if (!(await feedAuthorized(request))) return json({ error: "Não autorizado" }, 401);
  const db = serviceDb();
  if (!db) return json({ error: "Banco indisponível" }, 503);
  const { data, error } = await db.from("amazon_picks" as never).select("*").order("position", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  if (error) return json({ error: error.message }, 500);
  return json({ picks: data ?? [] });
};

export const POST: APIRoute = async ({ request }) => {
  if (!(await feedAuthorized(request))) return json({ error: "Não autorizado" }, 401);
  const db = serviceDb();
  if (!db) return json({ error: "Banco indisponível" }, 503);
  const b = (await request.json().catch(() => ({}))) as { link?: string; title?: string; image?: string };
  const title = (b.title ?? "").replace(/\s+/g, " ").trim();
  if (!b.link) return json({ error: "Cole o link da Amazon." }, 422);
  if (title.length < 3 || title.length > 200) return json({ error: "Escreva o nome do produto (3 a 200 caracteres)." }, 422);
  const asin = await resolveAsin(b.link);
  if (!asin || !ASIN.test(asin)) return json({ error: "Não achei o produto nesse link. Use o link de um produto (SiteStripe → Texto), não o de uma página de ofertas." }, 422);
  const row = { asin, url: b.link.trim(), title, image: okImage(b.image), active: true };
  const { data, error } = await db.from("amazon_picks" as never).upsert(row as never, { onConflict: "asin" }).select("*").single();
  if (error) return json({ error: error.message }, 500);
  return json({ pick: data }, 201);
};

export const PATCH: APIRoute = async ({ request, url }) => {
  if (!(await feedAuthorized(request))) return json({ error: "Não autorizado" }, 401);
  const db = serviceDb();
  const asin = url.searchParams.get("asin") ?? "";
  if (!db || !ASIN.test(asin)) return json({ error: "ASIN inválido" }, 422);
  const b = (await request.json().catch(() => ({}))) as { active?: unknown; title?: unknown; image?: unknown; position?: unknown };
  const changes: Record<string, unknown> = {};
  if (typeof b.active === "boolean") changes.active = b.active;
  if (typeof b.title === "string" && b.title.trim().length >= 3) changes.title = b.title.replace(/\s+/g, " ").trim().slice(0, 200);
  if (b.image !== undefined) changes.image = okImage(b.image);
  if (typeof b.position === "number" && Number.isFinite(b.position)) changes.position = Math.round(b.position);
  const { data, error } = await db.from("amazon_picks" as never).update(changes as never).eq("asin", asin).select("*").single();
  if (error) return json({ error: error.message }, 500);
  return json({ pick: data });
};

export const DELETE: APIRoute = async ({ request, url }) => {
  if (!(await feedAuthorized(request))) return json({ error: "Não autorizado" }, 401);
  const db = serviceDb();
  const asin = url.searchParams.get("asin") ?? "";
  if (!db || !ASIN.test(asin)) return json({ error: "ASIN inválido" }, 422);
  const { error } = await db.from("amazon_picks" as never).delete().eq("asin", asin);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
};
