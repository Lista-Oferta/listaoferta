/**
 * Login do app (e, no futuro, do site): Supabase Auth com código de 6 dígitos no e-mail (OTP).
 *
 * O Worker fala com o Supabase Auth usando a chave anon (só no servidor) e devolve a sessão ao app.
 * Dados da conta em public.profiles (RLS sem políticas: só a chave de serviço lê e grava).
 * Configuração no painel do Supabase: docs/app.md.
 */
import { publicDb, serviceDb } from "./db";

// Tipos do Supabase Auth tirados do cliente do site (o apps/web não depende do supabase-js direto).
type AuthClient = NonNullable<ReturnType<typeof publicDb>>;
type Session = NonNullable<Awaited<ReturnType<AuthClient["auth"]["verifyOtp"]>>["data"]["session"]>;
type AuthUser = Session["user"];

export interface AppUser {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
}

export interface AppSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: AppUser;
}

/** Mensagens do app (iguais às de docs/api-app.md do app). */
export const AUTH_MSG = {
  badEmail: "Confira o e-mail: parece que falta alguma coisa.",
  badCode: "Código errado ou vencido. Confira e tente de novo.",
  tooMany: "Muitas tentativas. Espere alguns minutos e tente de novo.",
  expired: "Sessão vencida. Entre de novo.",
  unavailable: "O login está indisponível agora. Tente mais tarde.",
} as const;

export const normalizeEmail = (v: unknown) => String(v ?? "").trim().toLowerCase().slice(0, 254);
export const isValidEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
export const cleanCode = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(0, 10);

/** Cliente do Supabase para chamadas de Auth (chave anon, sem guardar sessão; um por pedido). */
export const authClient = () => publicDb();

/** Lê o corpo JSON sem estourar (corpo inválido vira {}). */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const bearer = (request: Request) => (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();

async function profileName(userId: string): Promise<string | null> {
  const db = serviceDb();
  if (!db) return null;
  const { data } = await db.from("profiles" as never).select("name").eq("id", userId).maybeSingle();
  return (data as { name: string | null } | null)?.name ?? null;
}

export async function toUser(u: AuthUser, name?: string | null): Promise<AppUser> {
  return {
    id: u.id,
    email: u.email ?? "",
    name: name !== undefined ? name : await profileName(u.id),
    createdAt: u.created_at,
  };
}

export async function toSession(s: Session): Promise<AppSession> {
  return {
    accessToken: s.access_token,
    refreshToken: s.refresh_token,
    expiresAt: new Date((s.expires_at ?? Math.floor(Date.now() / 1000) + s.expires_in) * 1000).toISOString(),
    user: await toUser(s.user),
  };
}

/** Quem está chamando (pelo token do header Authorization), ou null se o token não vale. */
export async function userFromRequest(request: Request): Promise<{ user: AuthUser; jwt: string } | null> {
  const jwt = bearer(request);
  const db = authClient();
  if (!jwt || !db) return null;
  const { data, error } = await db.auth.getUser(jwt);
  return error || !data.user ? null : { user: data.user, jwt };
}
