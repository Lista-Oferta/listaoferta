/**
 * Blog automático no Studio.
 *  - O texto (1.200+ palavras), as fotos e a gravação ficam com o GitHub Actions (scripts/blog-generate.ts):
 *    o Worker grátis não tem CPU para isso. Aqui só ficam a configuração, o disparo na hora e a lista de posts.
 *  - Os posts moram no site (public.blog_posts), acessados pela API /api/feed/blog com o FEED_TOKEN.
 */
import { clean, type Env } from "./env";
import { db } from "./db";
import { dispatchWorkflow } from "./github";
import { DEFAULT_BLOG, MAX_BLOG_PER_DAY, type BlogConfig, type Brand } from "../shared/types";

export function sanitizeBlog(b: Partial<BlogConfig>, prev?: BlogConfig): BlogConfig {
  const base = { ...DEFAULT_BLOG, ...(prev ?? {}) };
  return {
    enabled: typeof b.enabled === "boolean" ? b.enabled : base.enabled,
    days: Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : base.days,
    hour: b.hour == null ? base.hour : Math.min(23, Math.max(0, Math.round(Number(b.hour)) || 0)),
    perDay: b.perDay == null ? (base.perDay ?? 1) : Math.min(MAX_BLOG_PER_DAY, Math.max(1, Math.round(Number(b.perDay)) || 1)),
    topics: Array.isArray(b.topics) ? b.topics.map((t) => String(t).replace(/\s+/g, " ").trim().slice(0, 120)).filter(Boolean).slice(0, 60) : base.topics,
    autoTopics: typeof b.autoTopics === "boolean" ? b.autoTopics : base.autoTopics,
    publish: typeof b.publish === "boolean" ? b.publish : base.publish,
    lastRun: typeof b.lastRun === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.lastRun) ? b.lastRun : base.lastRun,
  };
}

const brtNow = () => new Date(Date.now() - 3 * 3600_000);

/** Cron (a cada 10 min): no dia e na hora escolhidos, dispara 1 vez (o job escreve perDay posts em sequência). */
export async function blogRun(env: Env, brand: Brand): Promise<string> {
  const cfg = sanitizeBlog(brand.blog ?? {});
  if (!cfg.enabled) return "blog desligado";
  const now = brtNow();
  const today = now.toISOString().slice(0, 10);
  if (!cfg.days.includes(now.getUTCDay())) return "hoje não é dia de post";
  if (now.getUTCHours() !== cfg.hour) return `fora do horário (${cfg.hour}h)`;
  if (cfg.lastRun === today) return "já rodou hoje";
  if (!cfg.topics.length && !cfg.autoTopics) return "sem assuntos na fila";
  await db(env).update("studio_brands", `id=eq.${brand.id}`, { blog: { ...cfg, lastRun: today } });
  return `disparado (${cfg.perDay} post(s)): ${await dispatchWorkflow(env, "blog-auto.yml", { count: String(cfg.perDay) })}`;
}

/** Chama a API de blog do site (FEED_TOKEN). */
export async function siteBlog<T>(env: Env, brand: Brand, path: string, init: RequestInit = {}): Promise<T> {
  const base = (brand.source?.baseUrl ?? "https://www.listaoferta.com.br").replace(/\/$/, "");
  const res = await fetch(`${base}/api/feed/blog${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${clean(env.FEED_TOKEN) ?? ""}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `site respondeu ${res.status}`);
  return j;
}
