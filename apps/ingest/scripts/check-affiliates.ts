/**
 * Lojas desligadas na rede de afiliados: testa até 3 links de afiliado de cada loja ativa (ofertas em estoque,
 * senão cupons) e olha a resposta da própria rede, antes de chegar na loja.
 *   - Lomadee respondendo 404 "brand is disabled" em TODOS os links testados → a loja é pausada sozinha
 *     (max_products = 0 + is_active = false + cupons desativados), como a Drogasmil e a Drogaria Rosário (13/12/2026).
 *     A limpeza do catálogo (catalog_cleanup, a cada 6 h) tira as ofertas e o pg_cron refaz as vitrines em até 2 h.
 *   - Outro erro na rede (4xx/5xx do domínio da rede, antes da loja) → só avisa no resumo (pode ser instabilidade).
 *   - 403/429 do site da loja = anti-robô da loja: o link de afiliado funcionou, então está ok.
 * Religar uma loja: ver o comentário de packages/db/supabase/migrations/20261213210000_drogarias_lomadee_pausa.sql.
 *
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (GITHUB_STEP_SUMMARY opcional, para o resumo no GitHub)
 * Uso: pnpm --filter @listaoferta/ingest affiliates:check -- [--dry-run]
 */
import { appendFileSync } from "node:fs";
import { createServiceClient } from "@listaoferta/db";

const clean = (v: string | undefined) => (v ?? "").replace(/[^\x21-\x7E]/g, "");
const need = (k: string) => {
  const v = clean(process.env[k]);
  if (!v) throw new Error(`variável ${k} não definida`);
  return v;
};
const DRY = process.argv.includes("--dry-run");
const LINKS_PER_STORE = 3;
const CONCURRENCY = 6;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

const db = createServiceClient(need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"));

type Store = { id: number; slug: string; name: string; network: string };
type Verdict = "ok" | "disabled" | "network-error" | "unknown";
type Result = { store: Store; verdicts: { verdict: Verdict; detail: string }[] };

/**
 * Segue os redirecionamentos um a um. Enquanto estiver no domínio da rede (o do 1º link), um erro é da rede;
 * depois que sai para outro domínio (a loja), qualquer resposta conta como "o afiliado funcionou".
 */
async function follow(link: string): Promise<{ verdict: Verdict; detail: string }> {
  let url = link;
  const networkHost = new URL(link).host;
  for (let hop = 0; hop < 8; hop++) {
    let res: Response;
    try {
      res = await fetch(url, { redirect: "manual", headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(15_000) });
    } catch (e) {
      return { verdict: "unknown", detail: `sem resposta de ${new URL(url).host}` };
    }
    const host = new URL(url).host;
    const onNetwork = host === networkHost || hop === 0;
    if (res.status >= 300 && res.status < 400) {
      res.body?.cancel().catch(() => {});
      const next = res.headers.get("location");
      if (!next) return { verdict: "unknown", detail: `${res.status} sem destino em ${host}` };
      const to = new URL(next, url);
      if (to.host !== networkHost && to.host !== host) return { verdict: "ok", detail: to.host }; // chegou na loja (ou rede seguinte)
      url = to.href;
      continue;
    }
    const body = res.status >= 400 ? (await res.text().catch(() => "")).slice(0, 300) : "";
    if (!res.ok) res.body?.cancel().catch(() => {});
    if (onNetwork && res.status === 404 && /brand is disabled/i.test(body)) return { verdict: "disabled", detail: "brand is disabled" };
    if (onNetwork && res.status >= 400 && res.status !== 403 && res.status !== 429) {
      return { verdict: "network-error", detail: `${res.status} em ${host}: ${body.replace(/\s+/g, " ").slice(0, 80)}` };
    }
    return { verdict: "ok", detail: `${res.status} ${host}` };
  }
  return { verdict: "unknown", detail: "redirecionamentos demais" };
}

async function linksOf(store: Store): Promise<string[]> {
  const { data: offers, error } = await db
    .from("offers")
    .select("affiliate_url")
    .eq("store_id", store.id)
    .eq("in_stock", true)
    .limit(LINKS_PER_STORE);
  if (error) throw new Error(`ofertas de ${store.slug}: ${error.message}`);
  let links = (offers ?? []).map((o) => o.affiliate_url as string);
  if (links.length < LINKS_PER_STORE) {
    const { data: coupons } = await db
      .from("coupons")
      .select("affiliate_url")
      .eq("store_id", store.id)
      .eq("is_active", true)
      .limit(LINKS_PER_STORE - links.length);
    links = links.concat((coupons ?? []).map((c) => c.affiliate_url as string));
  }
  return [...new Set(links.filter((l) => /^https?:\/\//.test(l ?? "")))];
}

// lojas ativas e não pausadas (max_products = 0 é loja pausada ou só de cupons já tratada)
const { data: stores, error } = await db
  .from("stores")
  .select("id, slug, name, network, max_products")
  .eq("is_active", true)
  .order("name");
if (error) throw new Error(`lojas: ${error.message}`);
const list = (stores ?? []).filter((s) => s.max_products !== 0) as (Store & { max_products: number | null })[];

const results: Result[] = [];
let next = 0;
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (next < list.length) {
      const store = list[next++];
      const links = await linksOf(store);
      if (links.length === 0) continue; // sem ofertas nem cupons: nada para testar
      const verdicts = [];
      for (const l of links) verdicts.push(await follow(l));
      results.push({ store, verdicts });
    }
  }),
);

const disabled = results.filter((r) => r.verdicts.length > 0 && r.verdicts.every((v) => v.verdict === "disabled"));
const warnings = results.filter((r) => !disabled.includes(r) && r.verdicts.some((v) => v.verdict !== "ok"));

for (const r of disabled) {
  console.log(`[afiliados] DESLIGADA na ${r.store.network}: ${r.store.name} (${r.store.slug})${DRY ? " — dry-run, sem pausar" : " — pausando"}`);
  if (DRY) continue;
  const { error: e1 } = await db.from("stores").update({ max_products: 0, is_active: false }).eq("id", r.store.id);
  if (e1) throw new Error(`pausar ${r.store.slug}: ${e1.message}`);
  const { error: e2 } = await db.from("coupons").update({ is_active: false }).eq("store_id", r.store.id).eq("is_active", true);
  if (e2) throw new Error(`cupons de ${r.store.slug}: ${e2.message}`);
}
for (const r of warnings) {
  console.log(`[afiliados] aviso ${r.store.name} (${r.store.slug}, ${r.store.network}): ${r.verdicts.map((v) => `${v.verdict} ${v.detail}`).join(" | ")}`);
}
console.log(`[afiliados] ${results.length} lojas testadas · ${disabled.length} desligadas · ${warnings.length} com aviso${DRY ? " (dry-run)" : ""}`);

const summary = process.env.GITHUB_STEP_SUMMARY;
if (summary) {
  const lines = [
    `### Lojas nas redes de afiliados`,
    `${results.length} lojas testadas · **${disabled.length} desligadas** · ${warnings.length} com aviso${DRY ? " (dry-run)" : ""}`,
    ...disabled.map((r) => `- ❌ **${r.store.name}** (${r.store.network}): brand is disabled → ${DRY ? "seria pausada" : "pausada"}`),
    ...warnings.map((r) => `- ⚠️ ${r.store.name} (${r.store.network}): ${r.verdicts.map((v) => v.detail).join("; ")}`),
    "",
  ];
  appendFileSync(summary, lines.join("\n") + "\n");
}
