/**
 * Proteções das rotas públicas:
 * - rateLimited: limite por IP com o Rate Limiting da Cloudflare (o IP não é gravado em lugar nenhum);
 * - feedAuthorized: /api/feed/* só com o FEED_TOKEN (compartilhado com o Studio), para não ser raspado.
 */
import { env } from "cloudflare:workers";

type Limiter = { limit(o: { key: string }): Promise<{ success: boolean }> };

export async function rateLimited(request: Request, name: "API_LIMITER" | "ALERT_LIMITER" | "AUTH_LIMITER") {
  const limiter = (env as unknown as Record<string, Limiter | undefined>)[name];
  if (!limiter) return false;
  const ip = request.headers.get("cf-connecting-ip") ?? "sem-ip";
  try {
    return !(await limiter.limit({ key: ip })).success;
  } catch {
    return false;
  }
}

const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[^!-~]/g, "") : "");

/** Compara em tempo constante (digest SHA-256 dos dois lados). */
async function same(a: string, b: string) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const ua = new Uint8Array(x), ub = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < ua.length; i++) diff |= ua[i]! ^ ub[i]!;
  return diff === 0;
}

export async function feedAuthorized(request: Request) {
  const token = clean((env as unknown as Record<string, unknown>).FEED_TOKEN);
  if (!token) return true; // sem token configurado: aberto (compatibilidade)
  const got = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return got.length > 0 && (await same(got, token));
}

export const tooMany = () => Response.json({ ok: false, error: "Muitas tentativas. Aguarde um minuto." }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
