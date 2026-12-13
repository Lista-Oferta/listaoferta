import type { APIRoute } from "astro";
import { appError, preflight, privateJson } from "../../../lib/app-api";
import { AUTH_MSG, readBody, toUser, userFromRequest } from "../../../lib/app-auth";
import { serviceDb } from "../../../lib/db";
import { rateLimited } from "../../../lib/security";

/** GET /api/app/eu (Bearer) → User. */
export const GET: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, AUTH_MSG.tooMany, 429);
  const me = await userFromRequest(request);
  if (!me) return appError(request, AUTH_MSG.expired, 401);
  return privateJson(request, await toUser(me.user));
};

/** PATCH /api/app/eu { name } (Bearer) → User. Nome que aparece no perfil (até 40 letras). */
export const PATCH: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, AUTH_MSG.tooMany, 429);
  const me = await userFromRequest(request);
  if (!me) return appError(request, AUTH_MSG.expired, 401);
  const body = await readBody(request);
  const name = String(body.name ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40) || null;
  const db = serviceDb();
  if (!db) return appError(request, AUTH_MSG.unavailable, 503);
  const { error } = await db.from("profiles" as never).upsert({ id: me.user.id, name } as never);
  if (error) {
    console.error("[api/app/eu] nome", error.message);
    return appError(request, "Não foi possível salvar agora.", 503);
  }
  return privateJson(request, await toUser(me.user, name));
};

/**
 * DELETE /api/app/eu (Bearer) → 204. Apaga a conta e os dados dela (profiles sai junto, por cascade).
 * Exigência do Google Play para apps que criam conta (e da LGPD).
 */
export const DELETE: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "AUTH_LIMITER")) return appError(request, AUTH_MSG.tooMany, 429);
  const me = await userFromRequest(request);
  if (!me) return appError(request, AUTH_MSG.expired, 401);
  const db = serviceDb();
  if (!db) return appError(request, AUTH_MSG.unavailable, 503);
  const { error } = await db.auth.admin.deleteUser(me.user.id);
  if (error) {
    console.error("[api/app/eu] apagar", error.status, error.message);
    return appError(request, "Não foi possível apagar a conta agora. Tente mais tarde.", 503);
  }
  return privateJson(request, null, 204);
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
