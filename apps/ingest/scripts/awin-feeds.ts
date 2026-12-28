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
  VariantCollector,
  ownBrand,
  MIN_PRICE,
  type AwinFeed,
  type NormalizedOffer,
} from "@listaoferta/affiliates";
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";
import { createGunzip } from "node:zlib";
import { syncStores, upsertOffers } from "../src/sync";

/**
 * zlib aceita gzip com vários blocos (feeds no formato Google vêm assim).
 * Queda da conexão (ECONNRESET) vira erro do feed, não derruba o processo: pipe() não repassa erros.
 */
const gunzip = (s: ReadableStream<Uint8Array>) => {
  const src = Readable.fromWeb(s as unknown as NodeWebStream);
  const gz = createGunzip();
  src.on("error", (e) => gz.destroy(e));
  return Readable.toWeb(src.pipe(gz)) as unknown as ReadableStream<Uint8Array>;
};

const BATCH = 200;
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
      const collector = new VariantCollector();
      for await (const o of streamAwinFeed(feed, { gunzip })) {
        collector.add(o);
        n++;
      }
      const models = collector.offers();
      const live = models.filter((o) => o.inStock);
      console.log(
        `\n[dry-run] ${feed.advertiserName} (feed ${feed.feedId}, ${feed.format}): ${n} linhas válidas de ${feed.products}; ` +
          `${models.length} modelos, ${live.length} em estoque`,
      );
      const sample = [...live.filter((o) => o.variants).slice(0, 2), ...live.slice(0, 1)];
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

  // Lote que estoura o tempo do banco é dividido ao meio (C&A dava statement timeout com 200)
  const save = async (list: NormalizedOffer[]): Promise<number> => {
    try {
      return (await upsertOffers({}, db, "awin", list)).offers;
    } catch (e) {
      if (!/statement timeout/i.test(String(e)) || list.length <= 25) throw e;
      const h = list.length >> 1;
      return (await save(list.slice(0, h))) + (await save(list.slice(h)));
    }
  };

  // Lojas com vários feeds (ASICS, Mobly, Dafiti, Samsung...): todos num agrupador só, senão o mesmo produto
  // vira uma oferta por feed e o limite da loja vale por feed
  const byStore = new Map<string, typeof todo>();
  for (const t of todo) byStore.set(t.feed.advertiserId, [...(byStore.get(t.feed.advertiserId) ?? []), t]);

  let total = 0;
  for (const group of byStore.values()) {
    const { feed, account } = group[0]!;
    const feedIds = group.map((g) => g.feed.feedId).join("+");
    const info = await importInfo(db, feed.advertiserId).catch(() => null);
    if (info?.cap === 0) {
      console.log(`[awin] ${feed.advertiserName} (feed ${feedIds}): loja só com cupons (max_products = 0), pulando`);
      continue;
    }
    for (let attempt = 1; attempt <= 2; attempt++) {
      const started = Date.now();
      let count = 0;
      try {
        // 1 oferta por modelo (cores/tamanhos viram listas) e só o que está em estoque
        const collector = new VariantCollector();
        let read = 0;
        for (const g of group) {
          for await (const o of streamAwinFeed(g.feed, { gunzip })) {
            collector.add(o);
            read++;
          }
        }
        const keep = onlyFilter(info);
        const all = collector.offers().filter(keep);
        const storeInfo = info ?? (await importInfo(db, feed.advertiserId));
        const { storeId, offers: existing } = await existingOffers(db, feed.advertiserId);
        const live = all.filter((o) => o.inStock);
        // esgotadas: só interessa apagar as que o site tem
        const gone = all.filter((o) => !o.inStock && existing.has(o.externalId));
        for (let i = 0; i < gone.length; i += BATCH) await save(gone.slice(i, i + BATCH));
        // 1º todas as que já estão no site (preço em dia), mesmo que o feed tenha mais que o limite da loja
        const current = live.filter((o) => existing.has(o.externalId));
        // igual ao que está no banco: só marca como vista (bem mais leve que regravar e casar o produto)
        const same = current.filter((o) => unchanged(existing.get(o.externalId)!, o));
        const changed = current.filter((o) => !unchanged(existing.get(o.externalId)!, o));
        await touch(db, same.map((o) => existing.get(o.externalId)!.id));
        count += same.length;
        for (let i = 0; i < changed.length; i += BATCH) count += await save(changed.slice(i, i + BATCH));
        // 2º tira as que saíram do feed; 3º novidades, pela ordem de prioridade, até o limite da loja
        const expired = await expireUnseen(db, storeId, new Date(started - GRACE_MS), live.length, existing.size, feed.advertiserName);
        const room = Math.max(0, storeInfo.cap - (existing.size - gone.length - expired));
        const fresh = rank(storeInfo, live.filter((o) => !existing.has(o.externalId))).slice(0, room);
        for (let i = 0; i < fresh.length; i += BATCH) count += await save(fresh.slice(i, i + BATCH));
        total += count;
        console.log(
          `[awin] ${feed.advertiserName} (feed ${feedIds}, conta ${account}): ${read} linhas, ${all.length} modelos, ` +
            `${count} ofertas gravadas (${same.length} iguais, ${changed.length} mudaram, ${fresh.length} novas), ${expired} fora do feed apagadas em ${Math.round((Date.now() - started) / 1000)}s`,
        );
        break;
      } catch (e) {
        // queda de conexão ou banco lento: tenta mais uma vez; depois segue para o próximo feed
        const net = /terminated|ECONNRESET|socket|fetch failed|HTTP 5|statement timeout/i.test(String(e) + String((e as { cause?: unknown })?.cause ?? ""));
        console.error(`[awin] feed ${feedIds} (${feed.advertiserName}) falhou (tentativa ${attempt}):`, e);
        if (net && attempt < 2) continue;
        process.exitCode = 1;
        break;
      }
    }
  }
  console.log(`[awin] concluído: ${total} ofertas`);
}

type SiteOffer = {
  id: string; external_id: string; product_id: string | null; title: string; price: number; list_price: number | null;
  affiliate_url: string; image_url: string | null; in_stock: boolean; variants: Record<string, string[]> | null;
};

const variantKey = (v: Record<string, string[]> | null | undefined) =>
  JSON.stringify(Object.entries(v ?? {}).map(([k, list]) => [k, [...list].sort()]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1)));

function unchanged(a: SiteOffer, b: NormalizedOffer) {
  return !!a.product_id && a.in_stock && b.price >= MIN_PRICE && Number(a.price) === b.price && Number(a.list_price ?? 0) === (b.listPrice ?? 0) &&
    a.title === b.title && a.affiliate_url === b.affiliateUrl && a.image_url === (b.imageUrl ?? null) && variantKey(a.variants) === variantKey(b.variants);
}

async function touch(db: ReturnType<typeof createServiceClient>, ids: string[]) {
  const now = new Date().toISOString();
  for (let i = 0; i < ids.length; i += 150) {
    const { error } = await db.from("offers").update({ last_seen_at: now }).in("id", ids.slice(i, i + 150));
    if (error) throw new Error(`offers (vistas): ${error.message}`);
  }
}

/** Ofertas que o site já tem da loja, por id externo. */
async function existingOffers(db: ReturnType<typeof createServiceClient>, networkStoreId: string) {
  const { data: store, error } = await db.from("stores").select("id").eq("network", "awin").eq("network_store_id", networkStoreId).single();
  if (error) throw new Error(`stores: ${error.message}`);
  const storeId = (store as { id: number }).id;
  const offers = new Map<string, SiteOffer>();
  for (let after: string | null = null; ; ) {
    let q = db.from("offers").select("id, external_id, product_id, title, price, list_price, affiliate_url, image_url, in_stock, variants").eq("store_id", storeId).order("external_id").limit(1000);
    if (after !== null) q = q.gt("external_id", after);
    const { data, error: e } = await q;
    if (e) throw new Error(`offers: ${e.message}`);
    const page = (data ?? []) as unknown as SiteOffer[];
    for (const o of page) offers.set(o.external_id, o);
    if (page.length < 1000) return { storeId, offers };
    after = page[page.length - 1]!.external_id;
  }
}

/** Fora do feed há mais que isso sai do site (1 dia de folga para falha pontual da loja). */
const GRACE_MS = 36 * 3_600_000;
const MAX_EXPIRE = 2000; // por loja em cada importação

/** Apaga, em lotes, as ofertas que não vieram no feed. Feed pela metade (falha da loja) não apaga nada. */
async function expireUnseen(db: ReturnType<typeof createServiceClient>, storeId: number, before: Date, inFeed: number, onSite: number, name: string) {
  if (inFeed < onSite * 0.5) {
    if (onSite) console.warn(`[awin] ${name}: feed com ${inFeed} modelos para ${onSite} no site; nada foi apagado`);
    return 0;
  }
  let n = 0;
  for (let size = 200; n < MAX_EXPIRE; ) {
    const { data, error } = await db.rpc("expire_unseen_offers", { p_store: storeId, p_before: before.toISOString(), p_limit: size });
    if (error) {
      if (/timeout/i.test(error.message) && size > 25) {
        size = size >> 1;
        continue;
      }
      // não derruba a importação: tenta de novo na próxima
      console.error(`[awin] ${name}: expire_unseen_offers: ${error.message}`);
      break;
    }
    const d = Number(data ?? 0);
    n += d;
    if (!d) break;
  }
  return n;
}

/**
 * Ordem de prioridade para o limite de produtos por loja: os que mais saem
 * (clicados nos últimos 90 dias ou vendidos em 2+ lojas), depois a marca própria
 * da loja, depois o maior desconto. Só os primeiros `cap` seguem para o banco.
 */
type ImportInfo = { name: string; own_brands: string[]; cap: number; hot_pages: string[]; import_only?: string | null };

/** Loja com catálogo filtrado (stores.import_only, ex.: Carrefour só eletro): título + categoria do feed precisam casar. */
function onlyFilter(info: ImportInfo | null) {
  if (!info?.import_only) return () => true;
  // \m e \M (início/fim de palavra no Postgres) viram \b no JavaScript
  const re = new RegExp(info.import_only.replace(/\\[mM]/g, "\\b"), "i");
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return (o: NormalizedOffer) => re.test(norm(`${o.title} ${o.categoryHint ?? ""}`));
}

async function importInfo(db: ReturnType<typeof createServiceClient>, networkStoreId: string): Promise<ImportInfo> {
  const { data, error } = await db.rpc("store_import_info", { p_network: "awin", p_network_store_id: networkStoreId });
  if (error) throw new Error(`store_import_info: ${error.message}`);
  return (data ?? { name: "", own_brands: [], cap: 10000, hot_pages: [] }) as ImportInfo;
}

function rank(info: ImportInfo, offers: NormalizedOffer[]) {
  const hot = new Set(info.hot_pages);
  const page = (u: string) => u.split(/[?#]/)[0].toLowerCase();
  const disc = (o: NormalizedOffer) => (o.listPrice && o.listPrice > o.price ? 1 - o.price / o.listPrice : 0);
  const score = (o: NormalizedOffer) => (hot.has(page(o.url)) ? 4 : 0) + (ownBrand(o.brand, info.name, info.own_brands) ? 2 : 0);
  return offers
    .map((o) => ({ o, s: score(o), d: disc(o) }))
    .sort((a, b) => b.s - a.s || b.d - a.d || b.o.price - a.o.price)
    .slice(0, info.cap)
    .map((x) => x.o);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
