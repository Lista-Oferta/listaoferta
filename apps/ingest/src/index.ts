/**
 * Worker de ingestão — desenhado para caber no plano GRATUITO da Cloudflare
 * (10 ms de CPU por execução, 10 mil operações de fila por dia).
 *
 *   Cron (a cada 6h) → enfileira 1 tarefa "stores" e 1 "coupons" por rede
 *   "stores"         → sincroniza as lojas e enfileira 1 "store-offers" (página 1) por loja
 *   "store-offers"   → busca UMA página de produtos da loja, grava ofertas, casa produtos (GTIN)
 *                      e, se houver mais páginas, enfileira a próxima
 *   "coupons"        → sincroniza os cupons
 *   Cron diário      → marca como indisponíveis ofertas não vistas há 48h
 *
 * A fila roda com concorrência 1 para respeitar o limite da Lomadee (60 req/min).
 * No plano pago dá para aumentar PAGE_SIZE e processar várias páginas por tarefa.
 */
import { createServiceClient } from "@listaoferta/db";
import { createAwinAdapter, createLomadeeAdapter, createRakutenAdapter, type AffiliateAdapter } from "@listaoferta/affiliates";
import type { Env, IngestJob } from "./env";
import { expireStale, syncCoupons, syncStores, upsertOffers } from "./sync";
import { reindexAll, setupIndex } from "./indexer";
import { sendPriceAlerts } from "./alerts";

const PAGE_SIZE = 50;
const DAILY_CRON = "30 6 * * *";

/** Remove BOM, espaços e caracteres invisíveis colados junto com chaves. */
const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");

function adapters(env: Env): Record<string, AffiliateAdapter> {
  const list: Record<string, AffiliateAdapter> = {
    lomadee: createLomadeeAdapter({
      apiKey: clean(env.LOMADEE_API_KEY),
      channel: clean(env.LOMADEE_CHANNEL),
      subId: "listaoferta",
    }),
  };
  // Awin: lojas e cupons aqui; produtos via feeds no GitHub Actions (scripts/awin-feeds.ts)
  if (clean(env.AWIN_API_TOKEN) && clean(env.AWIN_PUBLISHER_ID)) {
    list.awin = createAwinAdapter({ apiToken: clean(env.AWIN_API_TOKEN), publisherIds: [clean(env.AWIN_PUBLISHER_ID_MEI), clean(env.AWIN_PUBLISHER_ID)].filter(Boolean) });
  }
  // Rakuten: lojas (parcerias ativas), cupons e produtos (Product Search API, paginado)
  if (clean(env.RAKUTEN_CLIENT_ID) && clean(env.RAKUTEN_CLIENT_SECRET) && clean(env.RAKUTEN_ACCOUNT_ID)) {
    list.rakuten = createRakutenAdapter({
      clientId: clean(env.RAKUTEN_CLIENT_ID),
      clientSecret: clean(env.RAKUTEN_CLIENT_SECRET),
      accountId: clean(env.RAKUTEN_ACCOUNT_ID),
    });
  }
  return list;
}

const db = (env: Env) => createServiceClient(clean(env.SUPABASE_URL), clean(env.SUPABASE_SERVICE_ROLE_KEY));

/** Enfileira a sincronização completa (rápido: só manda mensagens). */
async function startFullSync(env: Env) {
  const networks = Object.keys(adapters(env));
  await env.INGEST_QUEUE.sendBatch(
    networks.flatMap((network) => [
      { body: { type: "stores", network } satisfies IngestJob },
      { body: { type: "coupons", network } satisfies IngestJob },
    ]),
  );
  return { queued: networks };
}

async function runJob(env: Env, job: IngestJob) {
  const adapter = adapters(env)[job.network];
  if (!adapter) throw new Error(`rede desconhecida: ${job.network}`);
  const client = db(env);

  switch (job.type) {
    case "stores": {
      const storeIds = await syncStores(client, adapter);
      if (adapter.offerPaging === false) {
        console.log(`[ingest] ${job.network}: ${storeIds.length} lojas sincronizadas (produtos via feed)`);
        return;
      }
      // sendBatch aceita até 100 mensagens por chamada
      for (let i = 0; i < storeIds.length; i += 100) {
        await env.INGEST_QUEUE.sendBatch(
          storeIds.slice(i, i + 100).map((networkStoreId) => ({
            body: { type: "store-offers", network: job.network, networkStoreId, page: 1 } satisfies IngestJob,
          })),
        );
      }
      console.log(`[ingest] ${job.network}: ${storeIds.length} lojas sincronizadas e enfileiradas`);
      return;
    }
    case "coupons": {
      const r = await syncCoupons(client, adapter);
      console.log(`[ingest] ${job.network}: cupons ${JSON.stringify(r)}`);
      return;
    }
    case "store-offers": {
      const res = await adapter.fetchOffers({ networkStoreId: job.networkStoreId, page: job.page, pageSize: PAGE_SIZE });
      const r = await upsertOffers(env, client, job.network, res.offers);
      if (res.hasMore) await env.INGEST_QUEUE.send({ ...job, page: job.page + 1 });
      console.log(`[ingest] ${job.network}/${job.networkStoreId} p${job.page}: ${r.offers} ofertas${res.hasMore ? " (continua)" : ""}`);
      return;
    }
  }
}

export default {
  async scheduled(controller, env, ctx) {
    if (controller.cron === DAILY_CRON) {
      ctx.waitUntil(expireStale(env, db(env)).then((r) => console.log("[ingest] expire", JSON.stringify(r))));
    } else {
      ctx.waitUntil(startFullSync(env));
    }
    // Alertas de preço (em todo cron: 3x por dia)
    ctx.waitUntil(
      sendPriceAlerts(db(env), clean(env.RESEND_API_KEY), env.ALERT_FROM?.trim())
        .then((r) => console.log("[ingest] alertas", JSON.stringify(r)))
        .catch((e) => console.error("[ingest] alertas", e)),
    );
  },

  async queue(batch, env) {
    for (const msg of batch.messages) {
      try {
        await runJob(env, msg.body);
        msg.ack();
      } catch (e) {
        console.error("[ingest] tarefa falhou", JSON.stringify(msg.body), e);
        msg.retry({ delaySeconds: 60 * Math.min(10, msg.attempts) });
      }
    }
  },

  /**
   * Disparo manual (protegido):
   *   POST /run?task=full | stores | coupons | expire | reindex | setup-index | store&store=<id>
   */
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== "/run") return new Response("listaoferta-ingest", { status: 200 });
    const token = clean(env.ADMIN_TOKEN);
    if (!token || req.headers.get("authorization") !== `Bearer ${token}`) {
      return new Response("unauthorized", { status: 401 });
    }
    if (req.method !== "POST") return new Response("use POST", { status: 405 });

    const task = url.searchParams.get("task");
    const network = url.searchParams.get("network") ?? "lomadee";
    try {
      switch (task) {
        case "full":
          return Response.json(await startFullSync(env));
        case "stores":
        case "coupons":
          await env.INGEST_QUEUE.send({ type: task, network });
          return Response.json({ ok: true, queued: task });
        case "store": {
          const store = url.searchParams.get("store");
          if (!store) return new Response("informe ?store=", { status: 400 });
          await env.INGEST_QUEUE.send({ type: "store-offers", network, networkStoreId: store, page: 1 });
          return Response.json({ ok: true, queued: store });
        }
        case "expire":
          return Response.json(await expireStale(env, db(env)));
        case "alerts":
          return Response.json(await sendPriceAlerts(db(env), clean(env.RESEND_API_KEY), env.ALERT_FROM?.trim()));
        case "reindex":
          return Response.json(await reindexAll(env, db(env)));
        case "setup-index":
          await setupIndex(env);
          return Response.json({ ok: true });
        default:
          return new Response("task inválida", { status: 400 });
      }
    } catch (e) {
      console.error("[ingest] /run", task, e);
      return Response.json({ ok: false, error: String(e) }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env, IngestJob>;
