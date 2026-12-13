import type { APIRoute } from "astro";
import { appError, preflight, privateJson } from "../../../../lib/app-api";
import { AUTH_MSG, authClient, cleanCode, isValidEmail, normalizeEmail, readBody, toSession } from "../../../../lib/app-auth";
import { rateLimited } from "../../../../lib/security";

/** POST /api/app/auth/entrar { email, code } → Session. Confere o código do e-mail e abre a sessão. */
export const POST: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "AUTH_LIMITER")) return appError(request, AUTH_MSG.tooMany, 429);
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  const code = cleanCode(body.code);
  if (!isValidEmail(email)) return appError(request, AUTH_MSG.badEmail, 400);
  if (code.length < 6) return appError(request, AUTH_MSG.badCode, 400);
  const db = authClient();
  if (!db) return appError(request, AUTH_MSG.unavailable, 503);
  const { data, error } = await db.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.session) {
    if (error?.status === 429) return appError(request, AUTH_MSG.tooMany, 429);
    return appError(request, AUTH_MSG.badCode, 400);
  }
  return privateJson(request, await toSession(data.session));
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
