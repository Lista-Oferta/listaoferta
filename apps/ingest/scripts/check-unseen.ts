/**
 * Ofertas que o feed da Lomadee parou de mandar (não vistas há 48 h+ em relação à última importação da loja):
 * confere uma a uma na loja, em vez de apagar tudo.
 *   - à venda → corrige preço/estoque e marca como vista agora;
 *   - esgotada → sai do estoque (a limpeza de 6 h apaga);
 *   - página 404/410 → link morto (a limpeza apaga e bloqueia 90 dias);
 *   - loja não informa → não mexe.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * Uso: tsx scripts/check-unseen.ts [--dry-run] [--minutes=60] [--store=nome]
 */
import { createServiceClient } from "@listaoferta/db";
import { livePrice } from "@listaoferta/affiliates";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DRY = process.argv.includes("--dry-run");
const END = Date.now() + Number(arg("minutes") ?? 60) * 60_000;
const ONLY = arg("store")?.toLowerCase();
const GIVE_UP_AFTER = 15; // falhas seguidas sem nenhum sucesso: a loja não informa
const PARALLEL = 3; // por loja

const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));
type Row = { id: string; url: string; price: number; list_price: number | null; last_seen_at: string };

async function statusOf(url: string) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10_000) });
    await r.body?.cancel();
    return r.status;
  } catch {
    return 0;
  }
}

async function checkStore(store: { id: number; name: string }) {
  const { data: last } = await db.from("offers").select("last_seen_at").eq("store_id", store.id).order("last_seen_at", { ascending: false }).limit(1);
  const ult = (last as { last_seen_at: string }[] | null)?.[0]?.last_seen_at;
  if (!ult) return;
  const before = new Date(new Date(ult).getTime() - 48 * 3_600_000).toISOString();
  const rows: Row[] = [];
  for (let after = ""; ; ) {
    let q = db.from("offers").select("id, url, price, list_price, last_seen_at").eq("store_id", store.id).eq("in_stock", true)
      .is("link_dead_at", null).lt("last_seen_at", before).order("id").limit(1000);
    if (after) q = q.gt("id", after);
    const { data, error } = await q;
    if (error) throw new Error(`${store.name}: ${error.message}`);
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1]!.id;
  }
  if (!rows.length) return;

  const n = { iguais: 0, preco: 0, esgotadas: 0, mortas: 0, semResposta: 0, erros: 0 };
  const same: string[] = [];
  const flush = async (min: number) => {
    while (same.length >= min && same.length) {
      const ids = same.splice(0, 100);
      if (DRY) continue;
      const { error } = await db.from("offers").update({ last_seen_at: new Date().toISOString() }).in("id", ids);
      if (error) n.erros++;
    }
  };
  let i = 0, silent = 0;
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      while (i < rows.length && Date.now() < END && silent < GIVE_UP_AFTER) {
        const o = rows[i++]!;
        const live = await livePrice(o.url).catch(() => null);
        const now = new Date().toISOString();
        let patch: Record<string, unknown> | null = null;
        if (live) {
          silent = -1e9;
          if (!live.inStock || !(live.price > 0)) {
            n.esgotadas++;
            patch = { in_stock: false };
          } else {
            const list = live.listPrice && live.listPrice > live.price ? live.listPrice : null;
            if (Math.abs(live.price - Number(o.price)) < 0.01) {
              n.iguais++;
              same.push(o.id);
              await flush(100);
            } else {
              n.preco++;
              patch = { price: live.price, list_price: list, last_seen_at: now };
            }
          }
        } else {
          const st = await statusOf(o.url);
          if (st === 404 || st === 410) {
            n.mortas++;
            patch = { link_dead_at: now, in_stock: false };
          } else {
            n.semResposta++;
            silent++;
          }
        }
        if (patch && !DRY) {
          const { error } = await db.from("offers").update(patch).eq("id", o.id);
          if (error) n.erros++;
        }
      }
    }),
  );
  await flush(1);
  console.log(`[conferir] ${store.name}: ${Math.min(i, rows.length)}/${rows.length} · ${JSON.stringify(n)}`);
}

const { data: stores, error } = await db.from("stores").select("id, name").eq("network", "lomadee").eq("is_active", true);
if (error) throw new Error(error.message);
const list = (stores as { id: number; name: string }[]).filter((s) => !ONLY || s.name.toLowerCase().includes(ONLY));
let k = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (k < list.length) {
    const s = list[k++]!;
    await checkStore(s).catch((e) => console.error("[conferir]", String(e)));
  }
}));
console.log(`[conferir] fim${DRY ? " (dry-run)" : ""}`);
