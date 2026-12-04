/**
 * Automático, parte 2 (roda fora da Cloudflare: GitHub Actions de hora em hora, .github/workflows/studio-auto.yml).
 * O Worker grátis só tem 10 ms de CPU, pouco para gerar arte; aqui o Node gera com os mesmos modelos do editor.
 *
 * Para cada post automático "Aguardando aprovação" ainda sem arte:
 *   1. gera as artes em JPEG e envia ao Studio (PUT /api/posts/:id/imagens/:n);
 *   2. se o horário que criou o post tiver "Aprovar e publicar sozinho" ligado: aprova e publica;
 *      senão, deixa aguardando (com a arte pronta) para você aprovar.
 *
 * Variáveis: STUDIO_TOKEN (obrigatória), STUDIO_URL (padrão: o Studio publicado).
 * Uso local: pnpm --filter @listaoferta/studio exec tsx scripts/auto-render.tsx [--dry-run]
 */
import { existsSync, readFileSync } from "node:fs";
import type { Brand, Post, Target } from "../shared/types";
import { renderPostJpegs } from "./node-render";
import { linkCheck } from "../shared/link-check";
import { AUTO_PUBLISH_MAX_AGE_MS, autoPostBlocked } from "../shared/post-rules";

const vars: Record<string, string> = {};
if (existsSync(".dev.vars")) for (const l of readFileSync(".dev.vars", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0) vars[l.slice(0, i).trim()] = l.slice(i + 1).trim().replace(/^["']|["']$/g, ""); }
const TOKEN = (process.env.STUDIO_TOKEN ?? vars.STUDIO_TOKEN ?? "").replace(/[^\x21-\x7E]/g, "");
const BASE = (process.env.STUDIO_URL ?? "https://listaoferta-studio.listaoferta-web.workers.dev").replace(/\/$/, "");
const DRY = process.argv.includes("--dry-run");
if (!TOKEN) throw new Error("falta STUDIO_TOKEN");
/** Token do feed do site (/api/feed/*). */
const FEED_TOKEN = (process.env.FEED_TOKEN ?? vars.FEED_TOKEN ?? "").replace(/[^\x21-\x7E]/g, "");

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}/api/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j;
}

const { brand } = await call<{ brand: Brand }>("marca");
const { posts } = await call<{ posts: Post[] }>("posts?status=aguardando");
const todo = posts.filter((p) => p.origin === "auto" && !p.images.length);
console.log(`[auto] ${todo.length} post(s) automático(s) sem arte`);

let failed = 0;
for (const post of todo) {
  const label = `${post.id.slice(0, 8)} ${post.product.title.slice(0, 50)}`;
  try {
    // cupons da semana: não tem produto para conferir (os cupons vêm só os ativos)
    if (post.kind === "cupons") {
      const jpegs = await renderPostJpegs(post, brand);
      if (DRY) {
        console.log(`[auto] ${label}: ${jpegs.length} arte(s) de cupons (dry-run)`);
        continue;
      }
      for (let n = 0; n < jpegs.length; n++) await call(`posts/${post.id}/imagens/${n}`, { method: "PUT", body: new Uint8Array(jpegs[n]!), headers: { "Content-Type": "image/jpeg" } });
      const stale = Date.now() - new Date(post.created_at).getTime() > AUTO_PUBLISH_MAX_AGE_MS;
      if (!post.auto_publish || stale) {
        console.log(`[auto] ${label}: arte pronta, aguardando sua aprovação`);
        continue;
      }
      await call(`posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ status: "aprovado" }) });
      const targets: Target[] = brand.auto.targets?.length ? brand.auto.targets : ["instagram", "facebook"];
      const { post: done } = await call<{ post: Post }>(`posts/${post.id}/publicar`, { method: "POST", body: JSON.stringify({ targets }) });
      console.log(`[auto] ${label}: ${done.status}${done.error ? ` (${done.error})` : ""}`);
      if (done.status !== "publicado") failed++;
      continue;
    }
    // a oferta ainda existe? (site e loja) Se não, descarta em vez de postar link quebrado
    const fresh = await fetch(`${(brand.source?.baseUrl ?? "https://www.listaoferta.com.br").replace(/\/$/, "")}/api/feed/produto/${encodeURIComponent(post.product_ref)}`, { headers: FEED_TOKEN ? { Authorization: `Bearer ${FEED_TOKEN}` } : {} })
      .then((r) => (r.ok ? (r.json() as Promise<Post["product"]>) : null))
      .catch(() => null);
    // regras do automático de novo (o post pode ter sido criado antes de uma regra mudar)
    const blocked = autoPostBlocked({ ...post.product, ...(fresh ?? {}) });
    if (blocked) {
      console.log(`[auto] ${label}: DESCARTADO, ${blocked}`);
      if (!DRY) await call(`posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ status: "descartado" }) });
      continue;
    }
    const link = fresh ? await linkCheck(fresh) : { ok: false, reason: "o produto não está mais no site" };
    if (!link.ok) {
      console.log(`[auto] ${label}: DESCARTADO, ${link.reason}`);
      if (!DRY) await call(`posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ status: "descartado" }) });
      continue;
    }
    const jpegs = await renderPostJpegs(post, brand);
    if (DRY) {
      console.log(`[auto] ${label}: ${jpegs.length} arte(s) gerada(s) (dry-run, nada enviado)`);
      continue;
    }
    for (let n = 0; n < jpegs.length; n++) {
      await call(`posts/${post.id}/imagens/${n}`, { method: "PUT", body: new Uint8Array(jpegs[n]!), headers: { "Content-Type": "image/jpeg" } });
    }
    // cada horário do automático tem a sua chave "aprovar e publicar sozinho" (gravada no post)
    const stale = Date.now() - new Date(post.created_at).getTime() > AUTO_PUBLISH_MAX_AGE_MS;
    if (!post.auto_publish || stale) {
      console.log(`[auto] ${label}: arte pronta, aguardando sua aprovação${stale ? " (passou do horário, não publica sozinho)" : ""}`);
      continue;
    }
    await call(`posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ status: "aprovado" }) });
    const targets: Target[] = brand.auto.targets?.length ? brand.auto.targets : ["instagram", "facebook"];
    const { post: done } = await call<{ post: Post }>(`posts/${post.id}/publicar`, { method: "POST", body: JSON.stringify({ targets }) });
    console.log(`[auto] ${label}: ${done.status}${done.error ? ` (${done.error})` : ""}`);
    if (done.status !== "publicado") failed++;
  } catch (e) {
    failed++;
    console.error(`[auto] ${label}: ERRO ${(e as Error).message}`);
    // foto quebrada ou erro de render: tira da fila para não travar os próximos
    if (!DRY && /foto do produto/.test((e as Error).message)) {
      await call(`posts/${post.id}`, { method: "PATCH", body: JSON.stringify({ status: "descartado" }) }).catch(() => {});
    }
  }
}
if (failed) process.exitCode = 1;
