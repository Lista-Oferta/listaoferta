/**
 * Blog automático no Studio.
 *  - O texto (1.200+ palavras), as fotos e a gravação ficam com o GitHub Actions (scripts/blog-generate.ts):
 *    o Worker grátis não tem CPU para isso. Aqui só ficam a configuração, o disparo na hora e a lista de posts.
 *  - Os posts moram no site (public.blog_posts), acessados pela API /api/feed/blog com o FEED_TOKEN.
 */
import { clean, type Env } from "./env";
import { db } from "./db";
import { dispatchWorkflow } from "./github";
import { DEFAULT_BLOG, MAX_BLOG_DONE, MAX_BLOG_PER_DAY, MAX_USED_PHOTOS, type BlogConfig, type BlogDone, type Brand } from "../shared/types";

const normTopic = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * "Já criados": junta o que já está gravado com o que chegou (o painel pode estar com uma lista velha,
 * então nada some por engano). O mesmo assunto aparece 1 vez (a entrada mais completa/nova vence).
 * Para tirar um item da lista: doneRemove = [assunto] (ex.: "voltar para a fila").
 */
function mergeDone(prev: BlogDone[] = [], next: unknown, remove: string[]): BlogDone[] {
  const clean = (x: unknown): BlogDone | null => {
    const d = (x ?? {}) as Partial<BlogDone>;
    const topic = String(d.topic ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (!topic) return null;
    return {
      topic,
      origin: d.origin === "manual" || d.origin === "ia" ? d.origin : "fila",
      at: typeof d.at === "string" && !Number.isNaN(Date.parse(d.at)) ? d.at : new Date().toISOString(),
      ...(typeof d.slug === "string" && /^[a-z0-9-]{1,120}$/.test(d.slug) ? { slug: d.slug } : {}),
      ...(typeof d.title === "string" && d.title.trim() ? { title: d.title.trim().slice(0, 160) } : {}),
    };
  };
  const out = new Map<string, BlogDone>();
  for (const d of [...prev, ...(Array.isArray(next) ? next : [])].map(clean)) {
    if (!d) continue;
    const k = normTopic(d.topic);
    const old = out.get(k);
    // pedido novo do mesmo assunto ou a versão com o post pronto (slug) substitui a antiga
    out.set(k, old ? { ...old, ...d, origin: old.origin, slug: d.slug ?? old.slug, title: d.title ?? old.title } : d);
  }
  const rm = new Set(remove.map(normTopic));
  return [...out.values()].filter((d) => !rm.has(normTopic(d.topic))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_BLOG_DONE);
}

export function sanitizeBlog(b: Partial<BlogConfig> & { doneRemove?: unknown }, prev?: BlogConfig): BlogConfig {
  const base = { ...DEFAULT_BLOG, ...(prev ?? {}) };
  const remove = Array.isArray(b.doneRemove) ? b.doneRemove.map(String) : [];
  const done = mergeDone(base.done, b.done, remove);
  const doneSet = new Set(done.map((d) => normTopic(d.topic)));
  const photos = [...new Set([...(base.usedPhotos ?? []), ...(Array.isArray(b.usedPhotos) ? b.usedPhotos : [])].map(String).filter((u) => /^https:\/\//.test(u)).map((u) => u.slice(0, 400)))];
  const topics = Array.isArray(b.topics) ? b.topics.map((t) => String(t).replace(/\s+/g, " ").trim().slice(0, 120)).filter(Boolean).slice(0, 60) : base.topics;
  return {
    enabled: typeof b.enabled === "boolean" ? b.enabled : base.enabled,
    days: Array.isArray(b.days) ? [...new Set(b.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : base.days,
    hour: b.hour == null ? base.hour : Math.min(23, Math.max(0, Math.round(Number(b.hour)) || 0)),
    perDay: b.perDay == null ? (base.perDay ?? 1) : Math.min(MAX_BLOG_PER_DAY, Math.max(1, Math.round(Number(b.perDay)) || 1)),
    // assunto que já virou post não volta para a fila (painel aberto com a lista velha); o "voltar para a fila" tira dos criados antes
    topics: topics.filter((t) => !doneSet.has(normTopic(t))),
    autoTopics: typeof b.autoTopics === "boolean" ? b.autoTopics : base.autoTopics,
    publish: typeof b.publish === "boolean" ? b.publish : base.publish,
    lastRun: typeof b.lastRun === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.lastRun) ? b.lastRun : base.lastRun,
    week: b.week === undefined ? base.week : cleanWeek(b.week),
    runs: Array.isArray(b.runs) ? b.runs.filter((r) => typeof r === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}$/.test(r)).slice(-40) : base.runs,
    done,
    usedPhotos: photos.slice(-MAX_USED_PHOTOS),
  };
}

/** Plano da semana do blog: dia (0–6) → horas (0–23), até 10 posts por dia. */
function cleanWeek(w: unknown): Record<string, number[]> | undefined {
  if (!w || typeof w !== "object") return undefined;
  const out: Record<string, number[]> = {};
  for (let d = 0; d <= 6; d++) {
    const hours = (w as Record<string, unknown>)[String(d)];
    if (Array.isArray(hours)) out[String(d)] = hours.map((h) => Math.round(Number(h))).filter((h) => Number.isInteger(h) && h >= 0 && h <= 23).sort((a, b) => a - b).slice(0, 10);
  }
  return out;
}

const brtNow = () => new Date(Date.now() - 3 * 3600_000);

/** Cron (a cada 10 min): no dia e na hora escolhidos, dispara 1 vez (o job escreve perDay posts em sequência). */
export async function blogRun(env: Env, brand: Brand): Promise<string> {
  const cfg = sanitizeBlog(brand.blog ?? {});
  if (!cfg.enabled) return "blog desligado";
  const now = brtNow();
  const today = now.toISOString().slice(0, 10);
  // plano da semana: em cada horário marcado para hoje, dispara os posts daquela hora (1 por horário)
  if (cfg.week && Object.values(cfg.week).some((h) => h.length)) {
    const hour = now.getUTCHours();
    const count = (cfg.week[String(now.getUTCDay())] ?? []).filter((h) => h === hour).length;
    if (!count) return `sem post do blog às ${hour}h hoje`;
    const key = `${today}T${String(hour).padStart(2, "0")}`;
    if (cfg.runs?.includes(key)) return "já rodou nesta hora";
    if (!cfg.topics.length && !cfg.autoTopics) return "sem assuntos na fila";
    await db(env).update("studio_brands", `id=eq.${brand.id}`, { blog: { ...cfg, runs: [...(cfg.runs ?? []), key].slice(-40) } });
    return `disparado (${count} post(s)): ${await dispatchWorkflow(env, "blog-auto.yml", { count: String(Math.min(5, count)) })}`;
  }
  if (!cfg.days.includes(now.getUTCDay())) return "hoje não é dia de post";
  if (now.getUTCHours() !== cfg.hour) return `fora do horário (${cfg.hour}h)`;
  if (cfg.lastRun === today) return "já rodou hoje";
  if (!cfg.topics.length && !cfg.autoTopics) return "sem assuntos na fila";
  await db(env).update("studio_brands", `id=eq.${brand.id}`, { blog: { ...cfg, lastRun: today } });
  return `disparado (${cfg.perDay} post(s)): ${await dispatchWorkflow(env, "blog-auto.yml", { count: String(cfg.perDay) })}`;
}

/** Chama a API de blog do site (FEED_TOKEN). */
export function siteBlog<T>(env: Env, brand: Brand, path: string, init: RequestInit = {}): Promise<T> {
  return siteFeed<T>(env, brand, `blog${path}`, init);
}

/** Chama a API /api/feed/* do site (FEED_TOKEN), ex.: "amazon?asin=X". */
export async function siteFeed<T>(env: Env, brand: Brand, path: string, init: RequestInit = {}): Promise<T> {
  const base = (brand.source?.baseUrl ?? "https://www.listaoferta.com.br").replace(/\/$/, "");
  const res = await fetch(`${base}/api/feed/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${clean(env.FEED_TOKEN) ?? ""}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error ?? `site respondeu ${res.status}`);
  return j;
}
