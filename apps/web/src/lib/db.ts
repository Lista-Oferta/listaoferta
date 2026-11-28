import { createPublicClient, createServiceClient } from "@listaoferta/db";
import { getEnv } from "./env";

export function publicDb() {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = getEnv();
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  return createPublicClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

/** Somente no servidor (ex.: gravar cliques). */
export function serviceDb() {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = getEnv();
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  return createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
}
