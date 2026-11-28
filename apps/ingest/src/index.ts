/**
 * Worker de ingestão: roda via Cron, puxa dados das redes de afiliado,
 * grava no Supabase (fonte da verdade) e sincroniza o Meilisearch.
 *
 * Fluxo planejado (etapa 2):
 *   cron → para cada rede/categoria enfileira um job (Queue)
 *   consumer → fetchOffers → upsert stores/offers → matching (GTIN → título) → reindex produtos afetados
 */
import { createLomadeeAdapter, type AffiliateAdapter } from "@listaoferta/affiliates";

export interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  MEILI_HOST: string;
  MEILI_ADMIN_KEY: string;
  LOMADEE_APP_TOKEN: string;
  LOMADEE_SOURCE_ID: string;
}

function adapters(env: Env): AffiliateAdapter[] {
  return [
    createLomadeeAdapter({ appToken: env.LOMADEE_APP_TOKEN, sourceId: env.LOMADEE_SOURCE_ID }),
  ];
}

export default {
  async scheduled(controller, env, ctx) {
    for (const adapter of adapters(env)) {
      console.log(`[ingest] cron=${controller.cron} network=${adapter.network} — TODO`);
    }
    void ctx;
  },

  // Disparo manual em dev: GET http://localhost:8787/run
  async fetch(req, env) {
    if (new URL(req.url).pathname !== "/run") return new Response("ingest worker", { status: 200 });
    const names = adapters(env).map((a) => a.network);
    return Response.json({ ok: true, networks: names });
  },
} satisfies ExportedHandler<Env>;
