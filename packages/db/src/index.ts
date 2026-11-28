import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

export type { Database };

/** Client público (somente leitura via RLS). Seguro para o site. */
export function createPublicClient(url: string, anonKey: string) {
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false },
  });
}

/** Client com service role. Use SOMENTE em workers de backend (ingest/redirect). */
export function createServiceClient(url: string, serviceRoleKey: string) {
  return createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false },
  });
}
