import type { APIRoute } from "astro";
import { appError, preflight, privateJson } from "../../../../lib/app-api";
import { AUTH_MSG, authClient, readBody, toSession } from "../../../../lib/app-auth";
import { rateLimited } from "../../../../lib/security";

/** POST /api/app/auth/renovar { refreshToken } → Session nova (o accessToken do Supabase dura 1 h). */
export const POST: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, AUTH_MSG.tooMany, 429);
  const body = await readBody(request);
  const refreshToken = typeof body.refreshToken === "string" ? body.refreshToken.slice(0, 500) : "";
  if (!refreshToken) return appError(request, AUTH_MSG.expired, 401);
  const db = authClient();
  if (!db) return appError(request, AUTH_MSG.unavailable, 503);
  const { data, error } = await db.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) {
    // 4xx do Supabase = token recusado (o app sai da conta); o resto = falha temporária (o app tenta depois)
    if (error?.status && error.status >= 400 && error.status < 500) return appError(request, AUTH_MSG.expired, 401);
    console.error("[api/app/auth/renovar]", error?.status, error?.message);
    return appError(request, AUTH_MSG.unavailable, 503);
  }
  return privateJson(request, await toSession(data.session));
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
