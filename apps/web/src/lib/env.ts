import { env } from "cloudflare:workers";

export interface AppEnv {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  MEILI_HOST?: string;
  MEILI_SEARCH_KEY?: string;
}

export function getEnv(): AppEnv {
  return env as unknown as AppEnv;
}
