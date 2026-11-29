/** Acesso ao Supabase via REST (PostgREST + Storage), só com a chave de serviço. Sem dependências. */
import { clean, type Env } from "./env";

export function db(env: Env) {
  const base = env.SUPABASE_URL.replace(/\/$/, "");
  const key = clean(env.SUPABASE_SERVICE_ROLE_KEY)!;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

  async function rest<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${base}/rest/v1/${path}`, { ...init, headers: { ...headers, Prefer: "return=representation", ...(init.headers ?? {}) } });
    const text = await res.text();
    if (!res.ok) throw new Error(`supabase ${res.status}: ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : null) as T;
  }

  return {
    select: <T>(table: string, query: string) => rest<T[]>(`${table}?${query}`),
    insert: <T>(table: string, row: object) => rest<T[]>(table, { method: "POST", body: JSON.stringify(row) }).then((r) => r[0]!),
    update: <T>(table: string, query: string, changes: object) => rest<T[]>(`${table}?${query}`, { method: "PATCH", body: JSON.stringify(changes) }),
    async upload(path: string, body: ArrayBuffer, contentType: string) {
      const res = await fetch(`${base}/storage/v1/object/studio/${path}`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": contentType, "x-upsert": "true", "Cache-Control": "31536000" },
        body,
      });
      if (!res.ok) throw new Error(`storage ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return `${base}/storage/v1/object/public/studio/${path}`;
    },
  };
}
