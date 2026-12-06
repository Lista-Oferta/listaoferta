/**
 * Importa os feeds de produtos da Awin para o Supabase.
 * Roda fora do Worker (GitHub Actions, diário): os feeds são CSVs grandes e o plano
 * gratuito da Cloudflare só permite 10 ms de CPU por execução.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AWIN_PUBLISHER_ID, AWIN_API_TOKEN, AWIN_FEED_KEY
 * Conta CNPJ (opcional, tem prioridade): AWIN_PUBLISHER_ID_MEI, AWIN_FEED_KEY_MEI. A chave de feeds é por conta; o token da API é o mesmo.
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
  type AwinFeed,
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

/** Contas em ordem de prioridade: CNPJ (MEI) primeiro, depois PF. Sem a chave de feeds do CNPJ, os produtos vêm só da PF. */
function accounts() {
  const list = [{ name: "PF", publisherId: need("AWIN_PUBLISHER_ID"), feedKey: need("AWIN_FEED_KEY") }];
  const mei = { name: "CNPJ", publisherId: clean(process.env.AWIN_PUBLISHER_ID_MEI), feedKey: clean(process.env.AWIN_FEED_KEY_MEI) };
  if (mei.publisherId) list.unshift(mei);
  return list;
}

/** Feeds de cada loja aprovada, todos da mesma conta: a primeira em que a loja está aprovada e tem feed. */
async function pickFeeds(apiToken: string) {
  const chosen = new Map<string, { account: string; feeds: AwinFeed[] }>();
  for (const a of accounts()) {
    if (!a.feedKey) {
      console.warn(`[awin] conta ${a.name} sem chave de feeds (AWIN_FEED_KEY_MEI): produtos só da outra conta`);
      continue;
    }
    try {
      const joined = new Set((await createAwinAdapter({ apiToken, publisherIds: [a.publisherId] }).fetchStores()).map((s) => s.networkStoreId));
      if (!joined.size) {
        console.log(`[awin] conta ${a.name}: nenhuma loja aprovada ainda`);
        continue;
      }
      const mine = new Map<string, AwinFeed[]>();
      for (const f of await fetchAwinFeedList(a.publisherId, a.feedKey)) {
        if (joined.has(f.advertiserId) && !chosen.has(f.advertiserId)) mine.set(f.advertiserId, [...(mine.get(f.advertiserId) ?? []), f]);
      }
      for (const [id, feeds] of mine) chosen.set(id, { account: a.name, feeds });
      console.log(`[awin] conta ${a.name}: ${joined.size} lojas aprovadas, ${mine.size} com feed usado desta conta`);
    } catch (e) {
      // uma conta com problema não derruba a importação da outra
      console.error(`[awin] conta ${a.name} falhou:`, e);
      process.exitCode = 1;
    }
  }
  return [...chosen.values()].flatMap((c) => c.feeds.map((feed) => ({ feed, account: c.account })));
}

async function main() {
  const apiToken = need("AWIN_API_TOKEN");
  const picked = await pickFeeds(apiToken);

  if (dryRun) {
    const feeds = picked.map((p) => p.feed);
    // --feed de loja ainda não aprovada: procura na lista completa da conta PF
    if ([...onlyFeeds].some((id) => !feeds.some((f) => f.feedId === id))) {
      const all = await fetchAwinFeedList(need("AWIN_PUBLISHER_ID"), need("AWIN_FEED_KEY"));
      feeds.push(...all.filter((f) => !feeds.some((x) => x.feedId === f.feedId)));
    }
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
  const adapter = createAwinAdapter({ apiToken, publisherIds: accounts().map((a) => a.publisherId) });

  // 1. Lojas aprovadas (garante que existem antes das ofertas)
  const joined = new Set(await syncStores(db, adapter));
  console.log(`[awin] ${joined.size} lojas aprovadas no Brasil`);

  // 2. Feeds dessas lojas
  const todo = picked.filter(({ feed }) => joined.has(feed.advertiserId) && (!onlyFeeds.size || onlyFeeds.has(feed.feedId)));
  console.log(`[awin] ${todo.length} feeds para importar`);

  let total = 0;
  for (const { feed, account } of todo) {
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
      console.log(`[awin] ${feed.advertiserName} (feed ${feed.feedId}, conta ${account}): ${count} ofertas em ${Math.round((Date.now() - started) / 1000)}s`);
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
