/**
 * Verificador de links das ofertas: abre a página do produto na loja e marca o que saiu do ar.
 *   - 404/410, ou caiu na busca ou na página inicial da loja → link_dead_at (a oferta sai do estoque);
 *   - 200 → link vivo (se estava morto, volta);
 *   - 403/429/5xx/demora → não dá para saber (loja bloqueia robôs); só marca como conferida.
 * A foto também é conferida: 400/404/410 (ex.: loja que trocou de plataforma) → a foto é apagada e a
 * limpeza do catálogo tira o produto (regra "sem foto", product_excluded_reason).
 * Confere primeiro as nunca conferidas, depois as mais antigas (rodízio diário no GitHub Actions).
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Uso: pnpm --filter @listaoferta/ingest links:check -- [--limit=4000] [--store=rovitex] [--dry-run]
 */
import { createServiceClient } from "@listaoferta/db";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const LIMIT = Math.min(20000, Number(arg("limit") ?? 4000));
const STORE = arg("store");
const DRY = process.argv.includes("--dry-run");
const CONCURRENCY = 12; // no total (o limite por loja é PER_HOST)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

type Verdict = "dead" | "alive" | "unknown" | "throttled";

/** Página de produto que virou busca ou home da loja = produto retirado. */
function landedOff(from: URL, to: URL) {
  if (from.pathname.length <= 1) return false;
  if (to.pathname === "/" || to.pathname === "") return true;
  return /^\/(search|busca|pesquisa|catalogsearch)(\/|$)/i.test(to.pathname) || (to.searchParams.has("q") && !from.searchParams.has("q"));
}

async function request(url: string, method: "HEAD" | "GET") {
  const res = await fetch(url, { method, headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
  if (method === "GET") res.body?.cancel().catch(() => {});
  return res;
}

async function check(url: string): Promise<Verdict> {
  try {
    // HEAD é mais leve; algumas lojas não aceitam (405/501) → GET
    let res = await request(url, "HEAD");
    if (res.status === 405 || res.status === 501 || res.status === 403) res = await request(url, "GET");
    if (res.status === 429) return "throttled";
    if (res.status === 404 || res.status === 410) return "dead";
    if (landedOff(new URL(url), new URL(res.url || url))) return "dead";
    return res.ok ? "alive" : "unknown";
  } catch {
    return "unknown";
  }
}

/** Ritmo por loja: até 3 pedidos ao mesmo tempo por domínio, com pausa; 429 = espera e tenta de novo. */
const PER_HOST = 3;
const GAP_MS = 250;
const hosts = new Map<string, { active: number; next: number; pauseUntil: number }>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Foto quebrada? Só 400/404/410 contam (403/5xx/demora podem ser bloqueio de robô). */
async function imageDead(url: string): Promise<boolean> {
  try {
    let res = await fetch(url, { method: "HEAD", headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, { headers: { "User-Agent": UA, Range: "bytes=0-1023" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
      res.body?.cancel().catch(() => {});
    }
    return res.status === 400 || res.status === 404 || res.status === 410;
  } catch {
    return false;
  }
}

async function politeCheck(url: string): Promise<Verdict> {
  const host = new URL(url).host;
  const h = hosts.get(host) ?? { active: 0, next: 0, pauseUntil: 0 };
  hosts.set(host, h);
  for (let attempt = 0; attempt < 3; attempt++) {
    while (h.active >= PER_HOST || Date.now() < Math.max(h.next, h.pauseUntil)) await sleep(100);
    h.active++;
    h.next = Date.now() + GAP_MS;
    const v = await check(url);
    h.active--;
    if (v !== "throttled") return v;
    h.pauseUntil = Date.now() + 30_000 * (attempt + 1); // a loja pediu calma
  }
  return "throttled";
}

const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));

// fila: nunca conferidas primeiro, depois as mais antigas
type Row = { id: string; url: string | null; link_dead_at: string | null; image_url: string | null; product_id: string | null };
const rows: Row[] = [];
for (let from = 0; rows.length < LIMIT; from += 1000) {
  let q = db
    .from("offers")
    .select(STORE ? "id, url, link_dead_at, image_url, product_id, stores!inner(name)" : "id, url, link_dead_at, image_url, product_id")
    .not("url", "is", null)
    .order("link_checked_at", { ascending: true, nullsFirst: true })
    .range(from, from + Math.min(1000, LIMIT - rows.length) - 1);
  if (STORE) q = q.ilike("stores.name", `%${STORE}%`);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  rows.push(...((data ?? []) as unknown as Row[]));
  if (!data || data.length < 1000) break;
}
console.log(`[links] ${rows.length} ofertas para conferir${STORE ? ` (loja ~ ${STORE})` : ""}${DRY ? " (dry-run)" : ""}`);

const result: Record<Verdict, Row[]> = { dead: [], alive: [], unknown: [], throttled: [] };
const deadImages: Row[] = [];
let i = 0;
const started = Date.now();
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (i < rows.length) {
      const r = rows[i++]!;
      const v = await politeCheck(r.url!);
      result[v].push(r);
      if (v !== "dead" && r.image_url && (await imageDead(r.image_url))) deadImages.push(r);
      if (i % 500 === 0) console.log(`[links] ${i}/${rows.length} · mortos ${result.dead.length} · ${Math.round((Date.now() - started) / 1000)}s`);
    }
  }),
);

const now = new Date().toISOString();
async function update(ids: string[], values: Record<string, unknown>) {
  for (let k = 0; k < ids.length; k += 200) {
    const { error } = await db.from("offers").update(values).in("id", ids.slice(k, k + 200));
    if (error) throw new Error(`update: ${error.message}`);
  }
}
const newlyDead = result.dead.filter((r) => !r.link_dead_at).map((r) => r.id);
const stillDead = result.dead.filter((r) => r.link_dead_at).map((r) => r.id);
const revived = result.alive.filter((r) => r.link_dead_at).map((r) => r.id);
const alive = result.alive.filter((r) => !r.link_dead_at).map((r) => r.id);

if (!DRY) {
  await update(newlyDead, { link_dead_at: now, link_checked_at: now, in_stock: false });
  await update(stillDead, { link_checked_at: now });
  // voltou a existir: libera; o estoque volta na próxima importação do feed
  await update(revived, { link_dead_at: null, link_checked_at: now });
  // "throttled" (a loja pediu calma) fica sem data: volta na próxima rodada
  await update([...alive, ...result.unknown.map((r) => r.id)], { link_checked_at: now });
  // foto quebrada: some da oferta e do produto (se for a mesma); sem foto, a limpeza tira o produto
  await update(deadImages.map((r) => r.id), { image_url: null });
  for (const r of deadImages) {
    if (r.product_id) await db.from("products").update({ image_url: null }).eq("id", r.product_id).eq("image_url", r.image_url!);
  }
}
console.log(
  `[links] fim em ${Math.round((Date.now() - started) / 1000)}s · vivos ${result.alive.length} · mortos ${result.dead.length} (novos ${newlyDead.length}) · voltaram ${revived.length} · sem resposta ${result.unknown.length} · loja pediu calma ${result.throttled.length} · fotos quebradas ${deadImages.length}`,
);
