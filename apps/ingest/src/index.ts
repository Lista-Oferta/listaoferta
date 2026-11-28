/**
 * Worker de ingestão.
 *
 *   Cron (a cada 2h) → sincroniza lojas e cupons, e enfileira 1 job por loja
 *   Queue consumer   → busca até PAGES_PER_JOB páginas de produtos da loja,
 *                      grava ofertas, casa com produtos (GTIN) e reindexa a busca;
 *                      se houver mais páginas, enfileira a continuação.
 *   Cron diário      → marca como indisponíveis ofertas não vistas há 48h.
 *
 * A fila roda com concorrência 1 para respeitar o limite da Lomadee (60 req/min).
 */
import { createServiceClient } from "@listaoferta/db";
import { createLomadeeAdapter, type AffiliateAdapter } from "@listaoferta/affiliates";
import type { Env, IngestJob } from "./env";
import { expireStale, syncCoupons, syncStores, upsertOffers } from "./sync";
import { reindexAll, setupIndex } from "./indexer";

const PAGES_PER_JOB = 5;
const DAILY_CRON = "30 6 * * *";

function adapters(env: Env): Record<string, AffiliateAdapter> {
  return {
    lomadee: createLomadeeAdapter({ apiKey: env.LOMADEE_API_KEY, channel: env.LOMADEE_CHANNEL, subId: "listaoferta" }),
  };
}

const db = (env: Env) => createServiceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

async function runFullSync(env: Env) {
  const client = db(env);
  const summary: Record<string, unknown> = {};
  for (const [network, adapter] of Object.entries(adapters(env))) {
    const storeIds = await syncStores(client, adapter);
    const coupons = await syncCoupons(client, adapter);
    await env.INGEST_QUEUE.sendBatch(
      storeIds.map((networkStoreId) => ({
        body: { type: "store-offers", network, networkStoreId, page: 1 } satisfies IngestJob,
      })),
    );
    summary[network] = { stores: storeIds.length, coupons, jobs: storeIds.length };
  }
  console.log("[ingest] full sync", JSON.stringify(summary));
  return summary;
}

async function runStoreJob(env: Env, job: IngestJob) {
  const adapter = adapters(env)[job.network];
  if (!adapter) throw new Error(`rede desconhecida: ${job.network}`);
  const client = db(env);

  let page = job.page;
  let hasMore = true;
  let totalOffers = 0;
  for (let i = 0; i < PAGES_PER_JOB && hasMore; i++, page++) {
    const res = await adapter.fetchOffers({ networkStoreId: job.networkStoreId, page });
    const r = await upsertOffers(env, client, job.network, res.offers);
    totalOffers += r.offers;
    hasMore = res.hasMore;
  }
  if (hasMore) await env.INGEST_QUEUE.send({ ...job, page });
  console.log(`[ingest] ${job.network}/${job.networkStoreId} páginas ${job.page}-${page - 1}: ${totalOffers} ofertas${hasMore ? " (continua)" : ""}`);
}

export default {
  async scheduled(controller, env, ctx) {
    if (controller.cron === DAILY_CRON) {
      ctx.waitUntil(expireStale(env, db(env)).then((r) => console.log("[ingest] expire", JSON.stringify(r))));
    } else {
      ctx.waitUntil(runFullSync(env));
    }
  },

  async queue(batch, env) {
    for (const msg of batch.messages) {
      try {
        await runStoreJob(env, msg.body);
        msg.ack();
      } catch (e) {
        console.error("[ingest] job falhou", JSON.stringify(msg.body), e);
        msg.retry({ delaySeconds: 60 * Math.min(10, msg.attempts) });
      }
    }
  },

  /**
   * Disparo manual (protegido):
   *   POST /run?task=setup-index | full | coupons | expire | reindex | store&network=lomadee&store=<id>
   */
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/run") return new Response("listaoferta-ingest", { status: 200 });
    if (!env.ADMIN_TOKEN || req.headers.get("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) {
      return new Response("unauthorized", { status: 401 });
    }
    if (req.method !== "POST") return new Response("use POST", { status: 405 });

    const task = url.searchParams.get("task");
    try {
      switch (task) {
        case "setup-index":
          await setupIndex(env);
          return Response.json({ ok: true });
        case "full":
          return Response.json(await runFullSync(env));
        case "coupons":
          return Response.json(await syncCoupons(db(env), adapters(env).lomadee!));
        case "expire":
          return Response.json(await expireStale(env, db(env)));
        case "reindex":
          return Response.json(await reindexAll(env, db(env)));
        case "store": {
          const network = url.searchParams.get("network") ?? "lomadee";
          const store = url.searchParams.get("store");
          if (!store) return new Response("informe ?store=", { status: 400 });
          await env.INGEST_QUEUE.send({ type: "store-offers", network, networkStoreId: store, page: 1 });
          return Response.json({ ok: true, queued: store });
        }
        default:
          return new Response("task inválida", { status: 400 });
      }
    } catch (e) {
      console.error("[ingest] /run", task, e);
      return Response.json({ ok: false, error: String(e) }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env, IngestJob>;
