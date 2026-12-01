/**
 * Verificador de links das ofertas: abre a página do produto na loja e marca o que saiu do ar.
 *   - 404/410 ou redireciona para a página inicial da loja → link_dead_at (a oferta sai do estoque);
 *   - 200 → link vivo (se estava morto, volta);
 *   - 403/429/5xx/demora → não dá para saber (loja bloqueia robôs); só marca como conferida.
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
const CONCURRENCY = 6;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

type Verdict = "dead" | "alive" | "unknown";

async function check(url: string): Promise<Verdict> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(15_000) });
    res.body?.cancel().catch(() => {});
    if (res.status === 404 || res.status === 410) return "dead";
    const from = new URL(url);
    const to = new URL(res.url || url);
    if (from.pathname.length > 1 && (to.pathname === "/" || to.pathname === "")) return "dead";
    return res.ok ? "alive" : "unknown";
  } catch {
    return "unknown";
  }
}

const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));

// fila: nunca conferidas primeiro, depois as mais antigas
type Row = { id: string; url: string | null; link_dead_at: string | null };
const rows: Row[] = [];
for (let from = 0; rows.length < LIMIT; from += 1000) {
  let q = db
    .from("offers")
    .select(STORE ? "id, url, link_dead_at, stores!inner(name)" : "id, url, link_dead_at")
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

const result: Record<Verdict, Row[]> = { dead: [], alive: [], unknown: [] };
let i = 0;
const started = Date.now();
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (i < rows.length) {
      const r = rows[i++]!;
      result[await check(r.url!)].push(r);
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
  await update([...alive, ...result.unknown.map((r) => r.id)], { link_checked_at: now });
}
console.log(
  `[links] fim em ${Math.round((Date.now() - started) / 1000)}s · vivos ${result.alive.length} · mortos ${result.dead.length} (novos ${newlyDead.length}) · voltaram ${revived.length} · sem resposta ${result.unknown.length}`,
);
