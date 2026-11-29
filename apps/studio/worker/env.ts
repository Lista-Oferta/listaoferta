export interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** Senha de acesso ao painel (Bearer). */
  STUDIO_TOKEN: string;
  /** Textos com IA (opcional: sem ela, usa as regras). */
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  OPENAI_IMAGE_MODEL?: string;
}

/** Remove BOM, espaços e aspas coladas por engano (ver apps/web/src/lib/env.ts). */
export const clean = (v: unknown) => (typeof v === "string" ? v.replace(/[^\x21-\x7E]/g, "").replace(/^["']|["']$/g, "") || undefined : undefined);
