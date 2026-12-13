import type { APIRoute } from "astro";
import { appError, preflight, privateJson } from "../../../../lib/app-api";
import { AUTH_MSG, authClient, isValidEmail, normalizeEmail, readBody } from "../../../../lib/app-auth";
import { rateLimited } from "../../../../lib/security";

/**
 * POST /api/app/auth/codigo { email } → 204
 * Manda o código de 6 dígitos para o e-mail. Se for a primeira vez, a conta é criada.
 * Limites: AUTH_LIMITER por IP (Cloudflare) + os do próprio Supabase (1 e-mail por endereço a cada 60 s).
 */
export const POST: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "AUTH_LIMITER")) return appError(request, AUTH_MSG.tooMany, 429);
  const body = await readBody(request);
  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) return appError(request, AUTH_MSG.badEmail, 400);
  const db = authClient();
  if (!db) return appError(request, AUTH_MSG.unavailable, 503);
  const { error } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) {
    if (error.status === 429) return appError(request, AUTH_MSG.tooMany, 429);
    console.error("[api/app/auth/codigo]", error.status, error.code, error.message);
    return appError(request, AUTH_MSG.unavailable, 503);
  }
  return privateJson(request, null, 204);
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
