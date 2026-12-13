import type { APIRoute } from "astro";
import { preflight, privateJson } from "../../../../lib/app-api";
import { bearer } from "../../../../lib/app-auth";
import { serviceDb } from "../../../../lib/db";

/** POST /api/app/auth/sair (Bearer) → 204. Encerra a sessão no Supabase (o refreshToken deixa de valer). */
export const POST: APIRoute = async ({ request }) => {
  const jwt = bearer(request);
  const db = serviceDb();
  if (jwt && db) {
    const { error } = await db.auth.admin.signOut(jwt, "local");
    if (error && error.status !== 401 && error.status !== 403) console.error("[api/app/auth/sair]", error.status, error.message);
  }
  // Sempre 204: o app sai da conta de qualquer jeito.
  return privateJson(request, null, 204);
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
