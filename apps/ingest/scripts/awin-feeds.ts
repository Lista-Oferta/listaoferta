/**
 * Importa os feeds de produtos da Awin para o Supabase.
 * Roda fora do Worker (GitHub Actions, diário): os feeds são CSVs grandes e o plano
 * gratuito da Cloudflare só permite 10 ms de CPU por execução.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AWIN_PUBLISHER_ID, AWIN_API_TOKEN, AWIN_FEED_KEY
 *
 * Uso:
 *   pnpm --filter @listaoferta/ingest awin:feeds                       → importa todos os feeds aprovados
 *   pnpm --filter @listaoferta/ingest awin:feeds -- --dry-run --feed=115472   → só lê e mostra amostra (não grava)
 */
import { createServiceClient } from "@listaoferta/db";
import {
  createAwinAdapter,
  fetchAwinFeedList,
  streamAwinFeed,
  type NormalizedOffer,
} from "@listaoferta/affiliates";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { createGunzip } from "node:zlib";
import { syncStores, upsertOffers } from "../src/sync";

/** zlib aceita gzip com vários blocos (feeds no formato Google vêm assim). */
const gunzip = (s: ReadableStream<Uint8Array>) =>
  Readable.toWeb(Readable.fromWeb(s as unknown as NodeWebStream).pipe(createGunzip())) as unknown as ReadableStream<Uint8Array>;

const BATCH = 500;
const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const onlyFeeds = new Set(args.filter((a) => a.startsWith("--feed=")).map((a) => a.slice(7)));

async function main() {
  const publisherId = need("AWIN_PUBLISHER_ID");
  const feedKey = need("AWIN_FEED_KEY");
  const feeds = await fetchAwinFeedList(publisherId, feedKey);

  if (dryRun) {
    const pick = feeds.filter((f) => onlyFeeds.size ? onlyFeeds.has(f.feedId) : f.region === "BR").slice(0, 3);
    for (const feed of pick) {
      let n = 0;
      const sample: NormalizedOffer[] = [];
      for await (const o of streamAwinFeed(feed, { gunzip })) {
        if (sample.length < 3) sample.push(o);
        n++;
      }
      console.log(`\n[dry-run] ${feed.advertiserName} (feed ${feed.feedId}, ${feed.format}): ${n} ofertas válidas de ${feed.products}`);
      for (const o of sample) {
        console.log(JSON.stringify({ ...o, description: o.description?.slice(0, 60) }, null, 0).slice(0, 600));
      }
    }
    return;
  }

  const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));
  const adapter = createAwinAdapter({ apiToken: need("AWIN_API_TOKEN"), publisherId });

  // 1. Lojas aprovadas (garante que existem antes das ofertas)
  const joined = new Set(await syncStores(db, adapter));
  console.log(`[awin] ${joined.size} lojas aprovadas no Brasil`);

  // 2. Feeds dessas lojas
  const todo = feeds.filter((f) => joined.has(f.advertiserId) && (!onlyFeeds.size || onlyFeeds.has(f.feedId)));
  console.log(`[awin] ${todo.length} feeds para importar`);

  let total = 0;
  for (const feed of todo) {
    const started = Date.now();
    let count = 0;
    let buf: NormalizedOffer[] = [];
    try {
      for await (const o of streamAwinFeed(feed, { gunzip })) {
        buf.push(o);
        if (buf.length >= BATCH) {
          count += (await upsertOffers({}, db, "awin", buf)).offers;
          buf = [];
        }
      }
      if (buf.length) count += (await upsertOffers({}, db, "awin", buf)).offers;
      total += count;
      console.log(`[awin] ${feed.advertiserName} (feed ${feed.feedId}): ${count} ofertas em ${Math.round((Date.now() - started) / 1000)}s`);
    } catch (e) {
      console.error(`[awin] feed ${feed.feedId} (${feed.advertiserName}) falhou:`, e);
      process.exitCode = 1;
    }
  }
  console.log(`[awin] concluído: ${total} ofertas`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
