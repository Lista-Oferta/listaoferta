import { env } from "cloudflare:workers";

export interface AppEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  MEILI_HOST?: string;
  MEILI_SEARCH_KEY?: string;
  /** Alertas de preço por e-mail (Resend) */
  RESEND_API_KEY?: string;
  /** Remetente, ex.: ListaOferta <alertas@listaoferta.com.br> (só aparas de espaço) */
  ALERT_FROM?: string;
}

/**
 * Remove BOM (EF BB BF, que o PowerShell adiciona ao canalizar texto), espaços e aspas
 * coladas por engano. Uma chave com esses caracteres é recusada pelo Supabase/Meilisearch.
 */
function clean(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  // URLs e chaves de API só usam ASCII visível: descarta BOM, espaços, quebras de linha,
  // caracteres de largura zero e qualquer outro caractere invisível colado junto.
  const v = value.replace(/[^\x21-\x7E]/g, "").replace(/^["']|["']$/g, "");
  return v || undefined;
}

let cached: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cached) return cached;
  const raw = env as unknown as Record<string, unknown>;
  cached = {
    SUPABASE_URL: clean(raw.SUPABASE_URL),
    SUPABASE_ANON_KEY: clean(raw.SUPABASE_ANON_KEY),
    SUPABASE_SERVICE_ROLE_KEY: clean(raw.SUPABASE_SERVICE_ROLE_KEY),
    MEILI_HOST: clean(raw.MEILI_HOST),
    MEILI_SEARCH_KEY: clean(raw.MEILI_SEARCH_KEY),
    RESEND_API_KEY: clean(raw.RESEND_API_KEY),
    ALERT_FROM: typeof raw.ALERT_FROM === "string" ? raw.ALERT_FROM.replace(/^﻿/, "").trim() || undefined : undefined,
  };
  return cached;
}
