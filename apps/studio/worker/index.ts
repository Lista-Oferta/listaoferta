/**
 * API do Studio (criador de posts). O painel (SPA em src/) é servido pelos assets do worker.
 * Todas as rotas /api/* exigem Authorization: Bearer STUDIO_TOKEN.
 *
 *   GET    /api/marca                     marca + configurações
 *   PUT    /api/marca                     salva cores, estilo, automático, IA
 *   GET    /api/posts?status=…            lista
 *   POST   /api/posts {link|auto, format} cria (busca o produto + gera os textos)
 *   GET    /api/posts/:id
 *   PATCH  /api/posts/:id                 edita textos/estilo/cores/formato/status
 *   POST   /api/posts/:id/textos          gera os textos de novo
 *   POST   /api/posts/:id/fundo           gera fundo com IA (opção 2)
 *   PUT    /api/posts/:id/imagens/:n      envia a arte renderizada no painel (image/jpeg para publicar; png aceito)
 *   POST   /api/posts/:id/publicar {targets, when?}  publica agora ou agenda (Instagram / Página)
 *   GET    /api/img?u=URL                 proxy de imagem (o render no navegador precisa sem CORS)
 *   GET    /api/meta                      conexão com a Meta (Instagram + Página)
 *   POST   /api/meta/conectar {page_id?}  descobre Página e Instagram pelo token e salva
 *   PUT    /api/meta/grupo {group_url}    link do grupo (só atalho manual: a Meta não tem API de grupos)
 *   POST   /api/auto/rodar                roda o automático agora (cria 1 post, ignora o horário)
 *   cron   (a cada 10 min) publica os agendados; na hora configurada, cria os posts do automático
 */
import { generateBackground } from "./ai/background";
import { generateCopy } from "./ai/copy";
import { generateKindCopy, ruleModel } from "./ai/copy-kinds";
import { providersStatus, textModels } from "./ai/providers";
import { db } from "./db";
import { clean, type Env } from "./env";
import { sourceFor, type SuggestOpts } from "./sources";
import { discover, metaConfigured, publishFacebook, publishInstagram } from "./meta";
import { dispatchRoutines, dispatchWorkflow } from "./github";
import { blogRun, sanitizeBlog, siteBlog, siteFeed } from "./blog";
import { fullCaption } from "../shared/caption";
import { linkCheck } from "../shared/link-check";
import { livePrice } from "../shared/live-price";
import { clampCopy, ruleCopy } from "../shared/copy-rules";
import { finalizeCopy, legalLines } from "../shared/disclaimers";
import { autoSlots, FORMATS, KINDS, MAX_AUTO_SLOTS, STYLES, TARGETS, type AutoSlot, type WeekCell, type Brand, type Format, type Post, type PostCopy, type PostExtra, type PostKind, type PublishResult, type SourceProduct, type StyleKey, type Target, STORE_CHOICES } from "../shared/types";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const bad = (msg: string, status = 400) => json({ error: msg }, status);
const isFormat = (f: unknown): f is Format => typeof f === "string" && f in FORMATS;
const isStyle = (s: unknown): s is StyleKey => typeof s === "string" && s in STYLES;
const isKind = (k: unknown): k is PostKind => typeof k === "string" && k in KINDS;
const isTarget = (t: unknown): t is Target => typeof t === "string" && t in TARGETS;
const isColor = (c: unknown) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);

async function getBrand(env: Env): Promise<Brand> {
  const rows = await db(env).select<Brand>("studio_brands", "select=*&order=created_at&limit=1");
  if (!rows[0]) throw new Error("marca não encontrada (rode db/schema.sql)");
  return rows[0];
}

async function usedRefs(env: Env, brandId: string) {
  const since = new Date(Date.now() - 45 * 86400_000).toISOString();
  const rows = await db(env).select<{ product_ref: string }>("studio_posts", `select=product_ref&brand_id=eq.${brandId}&created_at=gt.${since}&status=neq.descartado&limit=1000`);
  return rows.map((r) => r.product_ref);
}

/** A foto abre? (responde 200, é imagem e não está vazia/quebrada) */
async function imageOk(url: string | null | undefined) {
  if (!url || !/^https?:\/\//.test(url)) return false;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (listaoferta-studio)" }, signal: AbortSignal.timeout(8000) });
    if (!res.ok || !/^image\//.test(res.headers.get("content-type") ?? "")) return false;
    const size = (await res.arrayBuffer()).byteLength;
    return size > 3000;
  } catch {
    return false;
  }
}

/**
 * Regra de todo post: confere na LOJA (não no nosso banco) se o produto existe, tem estoque e qual o preço.
 * Se a loja informar o preço, o post usa o preço real (o feed de afiliado pode estar atrasado).
 * Lojas que não informam (ex.: KaBuM bloqueia robôs) seguem com o preço do feed, que é atualizado todo dia.
 */
async function verifyAtStore(p: SourceProduct): Promise<{ ok: true; product: SourceProduct; changed: boolean } | { ok: false; reason: string }> {
  const link = await linkCheck(p);
  if (!link.ok) return { ok: false, reason: link.reason ?? "o produto saiu da loja" };
  const live = p.storeUrl ? await livePrice(p.storeUrl).catch(() => null) : null;
  if (!live) return { ok: true, product: p, changed: false };
  if (!live.inStock || !live.price) return { ok: false, reason: "o produto está sem estoque na loja" };
  if (Math.abs(live.price - p.price) < 0.01) return { ok: true, product: p, changed: false };
  const listPrice = live.listPrice ?? (p.listPrice && p.listPrice > live.price ? p.listPrice : null);
  return {
    ok: true,
    changed: true,
    product: { ...p, price: live.price, listPrice, discountPct: listPrice ? Math.round((1 - live.price / listPrice) * 100) : 0 },
  };
}

/** Lojas parceiras/grandes marcas que revezam nos posts automáticos depois do da KaBuM (a ordem gira a cada dia). */
const AUTO_STORES = ["adidas", "oppo", "friopecas", "centauro", "fastshop"];
/** Lojas com 1 post garantido por dia, nesta ordem (os primeiros posts do dia). */
const PRIORITY_STORES = ["samsung", "kabum"];

/**
 * Ordem de busca do automático, para variar as lojas:
 *  - o 1º post do dia é da Samsung e o 2º da KaBuM (garante 1 de cada por dia);
 *  - os seguintes: nunca Samsung/KaBuM de novo nem loja já usada hoje; primeiro as grandes marcas (AUTO_STORES, nos destaques
 *    e nos maiores descontos da loja), depois qualquer outra loja; por último, qualquer produto (para não ficar sem post).
 */
async function autoStorePlan(env: Env, brandId: string): Promise<Partial<SuggestOpts>[]> {
  const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  const rows = await db(env)
    .select<{ store: string | null }>("studio_posts", `select=store:product->store->>slug&brand_id=eq.${brandId}&origin=eq.auto&status=neq.descartado&created_at=gte.${today}T03:00:00Z&limit=20`)
    .catch(() => []);
  const used = [...new Set(rows.map((r) => r.store).filter((s): s is string => !!s))];
  // prioridade do dia: Samsung (prioridade total, 11/12/2026) e depois KaBuM; sem oferta boa de uma, tenta a outra
  const first = PRIORITY_STORES.filter((s) => !used.includes(s));
  if (first.length) return [...first.flatMap((s) => [{ source: "destaques" as const, stores: [s] }, { source: "loja" as const, stores: [s] }]), { source: "destaques" }, {}];
  const day = Math.floor((Date.now() - 3 * 3600_000) / 86400_000);
  const order = AUTO_STORES.map((_, i) => AUTO_STORES[(i + day) % AUTO_STORES.length]!).filter((s) => !used.includes(s));
  const skip = [...new Set([...PRIORITY_STORES, ...used])];
  return [
    ...order.flatMap((s) => [{ source: "destaques" as const, stores: [s] }, { source: "loja" as const, stores: [s] }]),
    { source: "destaques", skipStores: skip },
    { skipStores: skip },
    { source: "destaques", skipStores: ["kabum"] },
    {},
  ];
}

type Picked = { ok: true; product: SourceProduct; similar: SourceProduct[] } | { ok: false; reason: string };

/** Confere um candidato para o tipo de post: foto, loja (estoque e preço da loja) e o que cada tipo precisa. */
async function pickFor(kind: PostKind, c: SourceProduct, src: ReturnType<typeof sourceFor>): Promise<Picked> {
  if (!(await imageOk(c.image))) return { ok: false, reason: "a foto do produto não abre" };
  const v = await verifyAtStore(c);
  if (!v.ok) return { ok: false, reason: v.reason };
  const p = v.product;
  if (kind === "comparar-lojas") {
    // preço da loja principal conferido agora; ela precisa continuar a mais barata, com 5%+ de diferença para a mais cara
    const offers = (p.offers ?? []).map((o) => (o.store.slug === p.store.slug ? { ...o, price: p.price } : o)).sort((a, b) => a.price - b.price);
    if (offers.length < 2) return { ok: false, reason: "o produto está em uma loja só" };
    if (offers[0]!.store.slug !== p.store.slug || 1 - offers[0]!.price / offers.at(-1)!.price < 0.05) return { ok: false, reason: "não há diferença de preço entre as lojas" };
    return { ok: true, product: { ...p, offers }, similar: [] };
  }
  if (kind === "comparar-modelos") {
    const similar: SourceProduct[] = [];
    for (const s of await src.similar(p.slug, 2).catch(() => [])) {
      if (!(await imageOk(s.image))) continue;
      const sv = await verifyAtStore(s);
      if (sv.ok) similar.push(sv.product);
    }
    if (!similar.length) return { ok: false, reason: "não achei modelos parecidos no site" };
    return { ok: true, product: p, similar };
  }
  return { ok: true, product: p, similar: [] };
}

async function createPost(env: Env, brand: Brand, opts: { link?: string; auto?: boolean; format: Format; origin: "manual" | "auto"; style?: StyleKey; slot?: number | null; autoPublish?: boolean; kind?: PostKind; alsoStory?: boolean; store?: string }) {
  const kind = opts.kind ?? "oferta";
  const src = sourceFor(brand, clean(env.FEED_TOKEN));
  let product: SourceProduct | null = null;
  let similar: SourceProduct[] = [];
  let extra: PostExtra | null = null;
  if (kind === "cupons") {
    const coupons = await src.coupons(6);
    if (coupons.length < 3) throw Object.assign(new Error("Poucos cupons ativos agora (menos de 3)."), { status: 404 });
    const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
    const site = (brand.source?.baseUrl ?? "https://www.listaoferta.com.br").replace(/\/$/, "");
    product = { slug: `cupons-${today}`, url: `${site}/cupons`, title: "Cupons da semana", brand: null, category: null, image: null, price: 0, listPrice: null, discountPct: 0, store: coupons[0]!.store, storeCount: coupons.length, installments: null, freeShipping: false, coupon: null, attrs: {} };
    extra = { coupons };
  } else if (opts.link) {
    const c = await src.fromLink(opts.link);
    if (c) {
      // Regra (manual também): o produto precisa estar na loja, com estoque; o preço vem da loja
      const r = await pickFor(kind, c, src);
      if (!r.ok) throw Object.assign(new Error(`Não dá para criar este post: ${r.reason}.`), { status: 409 });
      ({ product, similar } = r);
    }
  } else {
    const exclude = await usedRefs(env, brand.id);
    // Regras do automático: destaques da home primeiro (sem comida/medicamento, filtrado na fonte);
    // só cria se a foto abrir e se o produto estiver na loja, com estoque (preço corrigido pela loja).
    // Variedade de lojas (autoStorePlan): 1 KaBuM por dia, os outros posts de lojas diferentes (adidas, Friopeças...)
    const base = { minDiscount: kind === "oferta" ? (brand.auto.minDiscount ?? 25) : 0, minPrice: brand.auto.minPrice ?? 30, exclude, limit: kind === "oferta" ? 6 : 3, ...(kind === "comparar-lojas" ? { minStores: 2 } : {}) };
    // comparações: direto nos destaques (o revezamento de lojas faria buscas demais com o filtro de 2+ lojas)
    let plan: Partial<SuggestOpts>[] = kind === "oferta" ? await autoStorePlan(env, brand.id) : [{ source: "destaques" }, {}];
    // horário com loja fixa: primeiro só essa loja (destaques e maiores descontos dela); se não houver nada bom, cai no plano normal
    if (opts.store) plan = [{ source: "destaques", stores: [opts.store] }, { source: "loja", stores: [opts.store] }, { stores: [opts.store] }, ...plan];
    // prazo: a Cloudflare corta pedidos longos e o painel espera; passou de 40 s, tenta só o plano geral
    const deadline = Date.now() + 40_000;
    for (const [n, step] of plan.entries()) {
      if (Date.now() > deadline && n < plan.length - 1) continue;
      for (const c of await src.suggest({ ...base, ...step }).catch(() => [])) {
        const r = await pickFor(kind, c, src);
        if (r.ok) {
          ({ product, similar } = r);
          break;
        }
      }
      if (product) break;
    }
  }
  if (!product) throw Object.assign(new Error(opts.link ? "Produto não encontrado ou sem oferta. Cole o link de um produto do ListaOferta." : "Nenhuma oferta nova com foto válida encontrada com esses critérios."), { status: 404 });

  let gen: { copy: PostCopy; by: "ia" | "regras"; model?: string; error?: string };
  if (kind === "oferta") gen = await generateCopy(env, brand, product, opts.format);
  else {
    if (kind === "comparar-modelos") {
      // do mais barato ao mais caro: o 1º é "para gastar menos", o último "o mais completo"
      const all = [product, ...similar].sort((a, b) => a.price - b.price);
      extra = { models: all.map((m, i) => ruleModel(m, i === 0 ? "barato" : i === all.length - 1 ? "completo" : "meio")) };
    }
    const r = await generateKindCopy(env, brand, kind, product, extra ?? {});
    gen = r;
    extra = r.extra;
  }
  // Reels + Story: o mesmo vídeo também vai para o Story
  if (opts.format === "reels" && opts.alsoStory) extra = { ...(extra ?? {}), alsoStory: true };
  const post = await db(env).insert<Post>("studio_posts", {
    brand_id: brand.id,
    origin: opts.origin,
    kind,
    extra,
    product_ref: product.slug,
    product,
    format: opts.format,
    style: opts.style ?? brand.style,
    colors: { primary: brand.primary_color, accent: brand.accent_color },
    copy: gen.copy,
    status: opts.origin === "auto" ? "aguardando" : "rascunho",
    error: gen.error ? `Textos por regras (IA falhou: ${gen.error})` : null,
    auto_slot: opts.slot ?? null,
    auto_publish: !!opts.autoPublish,
  });
  return { post, copyBy: gen.by, model: gen.model };
}

/** Publica um post aprovado nos destinos. Não repete destino que já deu certo. */
async function publishPost(env: Env, brand: Brand, post: Post, targets: Target[]): Promise<Post> {
  const d = db(env);
  // Regra: só publica se a oferta ainda existir (busca o produto de novo no site e confere site + loja)
  // cupons da semana: não tem produto (os cupons já vêm só os ativos, com mais de 2 dias de validade)
  const src = sourceFor(brand, clean(env.FEED_TOKEN));
  const fresh = post.kind === "cupons" ? post.product : await src.fromLink(post.product_ref).catch(() => null);
  const check = post.kind === "cupons" ? ({ ok: true, product: post.product, changed: false } as const) : fresh ? await verifyAtStore(fresh) : ({ ok: false, reason: "o produto não está mais no site" } as const);
  const block = async (reason: string) => {
    const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { status: "erro", error: `Não publicado: ${reason}.` });
    return saved!;
  };
  if (!check.ok) return block(check.reason);
  // Regra: o preço da arte não pode estar abaixo do preço atual da loja (+1% de folga)
  // comparar modelos: o preço em destaque é o do modelo MAIS BARATO ("a partir de"), não o do produto principal;
  // cada modelo é conferido com o próprio preço na arte
  const models = post.kind === "comparar-modelos" ? (post.extra?.models ?? []).slice(0, 3) : [];
  const brlF = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  for (const m of models) {
    let now = check.product;
    if (m.slug !== post.product_ref) {
      const other = await src.fromLink(m.slug).catch(() => null);
      const v = other ? await verifyAtStore(other) : ({ ok: false, reason: "o produto não está mais no site" } as const);
      if (!v.ok) return block(`${m.name}: ${v.reason}; crie o post de novo`);
      now = v.product;
    }
    if (now.price > m.price * 1.01) return block(`${m.name}: o preço subiu de ${brlF(m.price)} para ${brlF(now.price)} na loja; crie o post de novo`);
  }
  const artPrice = Number(String(post.copy.price ?? "").replace(/[^\d,]/g, "").replace(",", ".")) || post.product.price;
  if (post.kind !== "cupons" && !models.length && check.product.price > artPrice * 1.01) {
    return block(`o preço subiu de ${brlF(artPrice)} para ${brlF(check.product.price)} na loja; crie o post de novo`);
  }
  await d.update<Post>("studio_posts", `id=eq.${post.id}`, { status: "publicando", targets });
  const results: Partial<Record<Target, PublishResult>> = { ...post.publish_results };
  const caption = fullCaption(post.copy);
  const images = post.images.map((u) => u.replace(/\?v=\d+$/, ""));
  for (const t of targets) {
    if (results[t]?.id) continue;
    try {
      if (post.format === "reels" && !post.video_url) throw new Error("o vídeo do Reels ainda não foi gerado");
      results[t] = t === "instagram"
        ? await publishInstagram(env, brand.social ?? {}, post.format, images, caption, post.video_url, !!post.extra?.alsoStory)
        : // no Facebook o link no texto é clicável: leva direto ao produto
          await publishFacebook(env, brand.social ?? {}, post.format, images, post.video_url, !!post.extra?.alsoStory, `${caption}${linkText(post, brand, "facebook")}`);
    } catch (e) {
      results[t] = { error: (e as Error).message, at: new Date().toISOString() };
    }
    // grava já: se o Worker cair no meio (limite de subrequisições/tempo), o que saiu não se perde nem é publicado de novo
    if (results[t]?.id && targets.length > 1) await d.update("studio_posts", `id=eq.${post.id}`, { publish_results: results }).catch(() => null);
  }
  const failed = targets.filter((t) => !results[t]?.id);
  const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, {
    publish_results: results,
    status: failed.length ? "erro" : "publicado",
    published_at: failed.length < targets.length ? new Date().toISOString() : post.published_at,
    external_id: results.instagram?.id ?? results.facebook?.id ?? null,
    error: failed.length ? failed.map((t) => `${TARGETS[t]}: ${results[t]?.error}`).join(" · ") : null,
  } as Partial<Post>);
  return saved!;
}

/** Link do produto no fim do texto (Facebook e WhatsApp: lá o link é clicável e leva direto ao produto). */
function linkText(post: Post, brand: Brand, source: "facebook" | "whatsapp") {
  const utm = `utm_source=${source}&utm_medium=post`;
  const base = (brand.source?.baseUrl ?? "https://www.listaoferta.com.br").replace(/\/$/, "");
  const main = `${post.product.url}${post.product.url.includes("?") ? "&" : "?"}${post.kind === "cupons" ? `post=${post.id}&` : ""}${utm}`;
  const models =
    post.kind === "comparar-modelos" && (post.extra?.models?.length ?? 0) > 1
      ? `\n\nCada modelo:\n${post.extra!.models!.map((m) => `• ${m.name}: ${base}/produto/${m.slug}?${utm}`).join("\n")}`
      : "";
  return `\n\n👉 ${post.kind === "cupons" ? "Ver os cupons" : "Ver a oferta"}: ${main}${models}`;
}

/**
 * Texto do canal do WhatsApp, enxuto (a legenda do Instagram é longa demais e passa do limite de 1.024 caracteres
 * da legenda de imagem): chamada, produto(s) com preço e loja, 1 link por produto, textos de defesa e o link
 * para todas as promoções (/bio). Sem hashtags. O código do cupom nunca entra (só no site).
 */
function whatsappText(post: Post, brand: Brand) {
  const base = (brand.source?.baseUrl ?? "https://www.listaoferta.com.br").replace(/\/$/, "");
  const utm = "utm_source=whatsapp&utm_medium=post";
  const withUtm = (u: string) => `${u}${u.includes("?") ? "&" : "?"}${utm}`;
  const brl = (n: number) => `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const c = post.copy;
  const p = post.product;
  const lines: string[] = [`*${(c.headline || p.title).trim()}*`];

  if (post.kind === "comparar-modelos" && (post.extra?.models?.length ?? 0) > 1) {
    for (const m of post.extra!.models!) lines.push("", `• ${m.name}: *${brl(m.price)}* na ${m.store}`, `  ${withUtm(`${base}/produto/${m.slug}`)}`);
  } else if (post.kind === "cupons") {
    for (const k of (post.extra?.coupons ?? []).slice(0, 5)) lines.push(`• ${k.store.name}: ${k.discount && !k.title.includes(k.discount) ? `${k.discount} · ` : ""}${k.title}`.slice(0, 110));
    lines.push("", `👉 Ver os cupons: ${withUtm(`${p.url}${p.url.includes("?") ? "&" : "?"}post=${post.id}`)}`);
  } else {
    lines.push(p.title.length > 90 ? `${p.title.slice(0, 88).trimEnd()}…` : p.title);
    if (post.kind === "comparar-lojas" && (p.offers?.length ?? 0) > 1) {
      lines.push("", ...p.offers!.slice(0, 4).map((o, i) => `${i === 0 ? "✅" : "•"} ${o.store.name}: ${i === 0 ? `*${brl(o.price)}*` : brl(o.price)}`));
    } else {
      const old = c.oldPrice ? `De ~${c.oldPrice}~ por ` : "";
      lines.push("", `💰 ${old}*${c.price || brl(p.price)}*${c.storeLine ? ` ${c.storeLine}` : ` na ${p.store.name}`}`);
    }
    lines.push("", `👉 Ver a oferta: ${withUtm(p.url)}`);
  }
  lines.push("", ...legalLines(c), "", `🛍️ Todas as promoções: ${base}/bio?${utm}`);
  return lines.join("\n");
}

async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const token = clean(env.STUDIO_TOKEN);
  if (!token || req.headers.get("authorization") !== `Bearer ${token}`) return bad("Não autorizado", 401);
  const d = db(env);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const body = async <T>() => ((await req.json().catch(() => ({}))) ?? {}) as T;

  // ---- marca
  if (parts[0] === "marca") {
    const brand = await getBrand(env);
    // fundo com IA: desligado por enquanto (código mantido para o futuro)
    if (req.method === "GET") return json({ brand, ai: { copy: textModels(env).length > 0, background: false, providers: providersStatus(env) } });
    if (req.method === "PUT") {
      const b = await body<Partial<Brand>>();
      const changes: Partial<Brand> = {};
      if (typeof b.name === "string") changes.name = b.name.slice(0, 80);
      if (typeof b.handle === "string") changes.handle = b.handle.slice(0, 40);
      if (typeof b.logo_url === "string" && (b.logo_url === "" || b.logo_url.startsWith("https://"))) changes.logo_url = b.logo_url || null;
      if (typeof b.logo_dark_url === "string" && (b.logo_dark_url === "" || b.logo_dark_url.startsWith("https://"))) changes.logo_dark_url = b.logo_dark_url || null;
      if (isColor(b.primary_color)) changes.primary_color = b.primary_color;
      if (isColor(b.accent_color)) changes.accent_color = b.accent_color;
      if (isStyle(b.style)) changes.style = b.style;
      if (b.auto && typeof b.auto === "object") {
        const a = b.auto;
        // até 3 horários por dia, cada um com formato e "aprovar e publicar sozinho" próprios
        const slots: AutoSlot[] = (Array.isArray(a.slots) ? a.slots : autoSlots({ ...brand.auto, ...a })).slice(0, MAX_AUTO_SLOTS).map((x) => ({
          enabled: !!x.enabled,
          hour: Math.min(23, Math.max(0, Math.round(Number(x.hour)) || 0)),
          format: isFormat(x.format) ? x.format : "feed",
          publish: !!x.publish,
          kind: x.kind === "variado" || isKind(x.kind) ? x.kind : "variado",
          ...(x.story && x.format === "reels" ? { story: true } : {}),
          ...(typeof x.store === "string" && STORE_CHOICES.some((c) => c.slug === x.store) ? { store: x.store } : {}),
        }));
        // plano da semana: dia (0–6) → uma célula por horário (tipo e formato próprios, ou "off")
        let week: Record<string, WeekCell[]> | undefined;
        if (a.week && typeof a.week === "object") {
          week = {};
          for (let dd = 0; dd <= 6; dd++) {
            const cells = (a.week as Record<string, unknown>)[String(dd)];
            if (!Array.isArray(cells)) continue;
            week[String(dd)] = cells.slice(0, MAX_AUTO_SLOTS).map((c) => {
              const cell = (c ?? {}) as Partial<WeekCell>;
              const kind = cell.kind === "off" || cell.kind === "variado" || isKind(cell.kind) ? cell.kind : "variado";
              return isFormat(cell.format) ? { kind, format: cell.format, ...(cell.format === "reels" && cell.story ? { story: true } : {}) } : { kind };
            });
          }
        }
        changes.auto = {
          enabled: !!a.enabled,
          minDiscount: Math.min(90, Math.max(0, Number(a.minDiscount) || 25)),
          minPrice: Math.max(0, Number(a.minPrice) || 30),
          slots,
          ...(week ? { week } : {}),
          // dia do post de cupons (0–6); null = desligado
          couponDay: a.couponDay === null ? null : typeof a.couponDay === "number" && Number.isInteger(a.couponDay) && a.couponDay >= 0 && a.couponDay <= 6 ? a.couponDay : (brand.auto.couponDay ?? 5),
          targets: (Array.isArray(a.targets) ? a.targets.filter(isTarget) : ["instagram", "facebook"]) as Target[],
        };
      }
      if (b.blog && typeof b.blog === "object") changes.blog = sanitizeBlog(b.blog, brand.blog);
      if (b.ai && typeof b.ai === "object") changes.ai = { copy: b.ai.copy === "regras" ? "regras" : "auto", background: b.ai.background === "ia" ? "ia" : "modelo" };
      const [saved] = await d.update<Brand>("studio_brands", `id=eq.${brand.id}`, changes);
      return json({ brand: saved });
    }
  }

  // ---- proxy de imagem
  if (parts[0] === "img" && req.method === "GET") {
    const u = url.searchParams.get("u") ?? "";
    if (!/^https:\/\//.test(u)) return bad("URL inválida");
    const res = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (listaoferta-studio)" }, cf: { cacheTtl: 86400, cacheEverything: true } } as RequestInit);
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\//.test(type)) return bad("Imagem indisponível", 502);
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > 10_000_000) return bad("Imagem grande demais", 413);
    return new Response(res.body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400" } });
  }

  // ---- Destaques Amazon (curadoria por links, guardada no site): listar, adicionar, pausar, apagar
  if (parts[0] === "amazon") {
    const brand = await getBrand(env);
    const asin = /^[A-Z0-9]{10}$/.test(parts[1] ?? "") ? parts[1]! : "";
    try {
      if (!parts[1] && req.method === "GET") return json(await siteFeed(env, brand, "amazon"));
      if (!parts[1] && req.method === "POST") return json(await siteFeed(env, brand, "amazon", { method: "POST", body: JSON.stringify(await body()) }), 201);
      if (asin && req.method === "PATCH") return json(await siteFeed(env, brand, `amazon?asin=${asin}`, { method: "PATCH", body: JSON.stringify(await body()) }));
      if (asin && req.method === "DELETE") return json(await siteFeed(env, brand, `amazon?asin=${asin}`, { method: "DELETE" }));
    } catch (e) {
      return bad((e as Error).message, 422);
    }
  }

  // ---- blog automático: lista (do site), gerar agora, publicar/tirar do ar
  if (parts[0] === "blog") {
    const brand = await getBrand(env);
    if (!parts[1] && req.method === "GET") {
      const r = await siteBlog<{ posts: unknown[] }>(env, brand, "");
      return json({ posts: r.posts, config: sanitizeBlog(brand.blog ?? {}) });
    }
    if (parts[1] === "gerar" && req.method === "POST") {
      const b = await body<{ topic?: string }>();
      const topic = String(b.topic ?? "").replace(/[^\p{L}\p{N} ,.!?'-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 120);
      // sem assunto digitado: o próximo da fila já sai dela aqui (pedidos em paralelo não repetem assunto)
      let pick = topic;
      const cfg = sanitizeBlog(brand.blog ?? {});
      const fromQueue = !pick && cfg.topics.length > 0;
      if (fromQueue) pick = cfg.topics[0]!;
      // o assunto sai da fila e entra em "Já criados" na hora (o post é ligado a ele quando fica pronto)
      if (pick) {
        const next = sanitizeBlog({ ...cfg, topics: fromQueue ? cfg.topics.slice(1) : cfg.topics, done: [{ topic: pick, origin: fromQueue ? "fila" : "manual", at: new Date().toISOString() }] }, cfg);
        await db(env).update("studio_brands", `id=eq.${brand.id}`, { blog: next });
      }
      const r = await dispatchWorkflow(env, "blog-auto.yml", { force: "true", ...(pick ? { topic: pick } : {}) });
      return r === "ok" ? json({ ok: true }) : bad(r, 502);
    }
    if (parts[1] && req.method === "PATCH") {
      const b = await body<{ status?: string }>();
      await siteBlog(env, brand, `/${encodeURIComponent(parts[1])}`, { method: "PATCH", body: JSON.stringify({ status: b.status }) });
      return json({ ok: true });
    }
  }

  // ---- testa o token do GitHub (dispara a geração das artes pendentes)
  if (parts[0] === "github" && parts[1] === "testar" && req.method === "POST") {
    const r = await dispatchWorkflow(env, "studio-auto.yml");
    return r === "ok" ? json({ ok: true }) : bad(r, 502);
  }

  // ---- automático: rodar agora (teste)
  if (parts[0] === "auto" && parts[1] === "rodar" && req.method === "POST") {
    const r = await autoRun(env, true);
    return r.error ? bad(r.error, 404) : json(r);
  }

  // ---- conexão Meta
  if (parts[0] === "meta") {
    const brand = await getBrand(env);
    if (!parts[1] && req.method === "GET") return json({ configured: metaConfigured(env), social: brand.social ?? {} });
    if (parts[1] === "conectar" && req.method === "POST") {
      const b = await body<{ page_id?: string }>();
      try {
        const social = { ...(brand.social ?? {}), ...(await discover(env, b.page_id)) };
        const [saved] = await d.update<Brand>("studio_brands", `id=eq.${brand.id}`, { social });
        return json({ configured: true, social: saved!.social });
      } catch (e) {
        return bad((e as Error).message, 502);
      }
    }
    if (parts[1] === "grupo" && req.method === "PUT") {
      const b = await body<{ group_url?: string }>();
      const g = (b.group_url ?? "").trim();
      if (g && !/^https:\/\/(www\.)?facebook\.com\/groups\/[\w.-]+\/?$/.test(g)) return bad("Use o link do grupo: https://www.facebook.com/groups/...");
      const [saved] = await d.update<Brand>("studio_brands", `id=eq.${brand.id}`, { social: { ...(brand.social ?? {}), group_url: g || undefined } });
      return json({ configured: metaConfigured(env), social: saved!.social });
    }
  }

  // ---- posts
  // ---- canal do WhatsApp (extensão do Chrome: prepara arte + texto no WhatsApp Web e a pessoa só dá Enter)
  if (parts[0] === "whatsapp") {
    const brand = await getBrand(env);
    const id = parts[1];
    if (!id && req.method === "GET") {
      const posts = await d.select<Post>("studio_posts", `select=*&brand_id=eq.${brand.id}&status=in.(publicado,aprovado,agendado)&order=created_at.desc&limit=20`);
      return json({
        posts: posts
          .filter((p) => p.images?.[0])
          .map((p) => ({
            id: p.id,
            title: p.copy.headline || p.product.title,
            kind: p.kind,
            status: p.status,
            image: p.images[0]!.replace(/\?v=\d+$/, ""),
            text: whatsappText(p, brand),
            sentAt: p.extra?.whatsappAt ?? null,
            createdAt: p.created_at,
          })),
      });
    }
    // marca como enviado ao canal (a lista mostra ✓)
    if (id && /^[0-9a-f-]{36}$/i.test(id) && req.method === "POST") {
      const [p] = await d.select<Post>("studio_posts", `select=id,extra&id=eq.${id}&brand_id=eq.${brand.id}`);
      if (!p) return bad("post não encontrado", 404);
      await d.update<Post>("studio_posts", `id=eq.${id}`, { extra: { ...(p.extra ?? {}), whatsappAt: new Date().toISOString() } } as Partial<Post>);
      return json({ ok: true });
    }
    return bad("rota inválida", 404);
  }

  if (parts[0] === "posts") {
    const brand = await getBrand(env);
    const id = parts[1];
    if (id && !/^[0-9a-f-]{36}$/i.test(id)) return bad("id inválido");

    if (!id && req.method === "GET") {
      const status = url.searchParams.get("status");
      const filter = status && /^[a-z,]+$/.test(status) ? `&status=in.(${status})` : "&status=neq.descartado";
      return json({ posts: await d.select<Post>("studio_posts", `select=*&brand_id=eq.${brand.id}${filter}&order=created_at.desc&limit=60`) });
    }
    if (!id && req.method === "POST") {
      const b = await body<{ link?: string; auto?: boolean; format?: Format; style?: StyleKey; kind?: PostKind }>();
      const kind = isKind(b.kind) ? b.kind : "oferta";
      if (!b.link && !b.auto && kind !== "cupons") return bad("Informe um link de produto ou peça uma oferta automática.");
      try {
        return json(await createPost(env, brand, { link: kind === "cupons" ? undefined : b.link, format: isFormat(b.format) ? b.format : "feed", origin: "manual", style: isStyle(b.style) ? b.style : undefined, kind }), 201);
      } catch (e) {
        return bad((e as Error).message, (e as { status?: number }).status ?? 500);
      }
    }

    const [post] = id ? await d.select<Post>("studio_posts", `select=*&id=eq.${id}&brand_id=eq.${brand.id}`) : [];
    if (!post) return bad("Post não encontrado", 404);

    if (parts.length === 2 && req.method === "GET") return json({ post });
    if (parts.length === 2 && req.method === "PATCH") {
      const b = await body<Partial<Post>>();
      const changes: Partial<Post> = {};
      if (b.copy) {
        // edição manual: respeita o texto do usuário (inclusive preço), só aplica limites de segurança
        const merged = { ...post.copy, ...b.copy } as PostCopy;
        // os avisos obrigatórios (estoque/cupom) são reaplicados por último: não dá para apagar na edição
        changes.copy = finalizeCopy({ ...clampCopy(merged, { ...ruleCopy(post.product), ...merged }), price: String(merged.price).slice(0, 20), oldPrice: String(merged.oldPrice ?? "").slice(0, 20), coupon: String(merged.coupon ?? "").slice(0, 40) });
      }
      if (isStyle(b.style)) changes.style = b.style;
      if (isFormat(b.format)) changes.format = b.format;
      if (b.colors && isColor(b.colors.primary) && isColor(b.colors.accent)) changes.colors = b.colors;
      if (b.status && ["rascunho", "aguardando", "aprovado", "descartado"].includes(b.status)) changes.status = b.status;
      if (b.scheduled_at === null || (typeof b.scheduled_at === "string" && !Number.isNaN(Date.parse(b.scheduled_at)))) changes.scheduled_at = b.scheduled_at;
      if (b.background === null) changes.background = null;
      // Reels + Story (liga/desliga no editor)
      const alsoStory = (b as { alsoStory?: unknown }).alsoStory;
      if (typeof alsoStory === "boolean") changes.extra = { ...(post.extra ?? {}), alsoStory };
      // Reels: mudou DE VERDADE texto, estilo, cor, formato ou fundo → o vídeo antigo não vale mais (gere de novo).
      // O editor reenvia texto/estilo/cor/formato em todo salvar e no "Aprovar", mesmo sem mudança: comparar,
      // senão aprovar apagava o vídeo recém-gerado e a publicação falhava com "o vídeo ainda não foi gerado".
      // comparação sem depender da ordem das chaves
      const stable = (v: unknown): string =>
        v && typeof v === "object" && !Array.isArray(v)
          ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`
          : JSON.stringify(v ?? null);
      const same = (a: unknown, b: unknown) => stable(a) === stable(b);
      const mudou =
        (changes.copy && !same(changes.copy, post.copy)) ||
        (changes.style && changes.style !== post.style) ||
        (changes.colors && !same(changes.colors, post.colors)) ||
        (changes.format && changes.format !== post.format) ||
        (changes.background === null && post.background);
      if (post.video_url && mudou) changes.video_url = null;
      const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, changes);
      return json({ post: saved });
    }
    if (parts[2] === "textos" && req.method === "POST") {
      if ((post.kind ?? "oferta") !== "oferta") {
        const r = await generateKindCopy(env, brand, post.kind as Exclude<PostKind, "oferta">, post.product, post.extra ?? {});
        const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { copy: r.copy, extra: r.extra, error: r.error ? `Textos por regras (IA falhou: ${r.error})` : null });
        return json({ post: saved, copyBy: r.by });
      }
      const { copy, by, error } = await generateCopy(env, brand, post.product, post.format);
      const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { copy, error: error ? `Textos por regras (IA falhou: ${error})` : null });
      return json({ post: saved, copyBy: by });
    }
    if (parts[2] === "fundo" && req.method === "POST") {
      if (brand.ai?.background !== "ia") return bad("Fundo com IA está desligado nas configurações.", 409);
      try {
        const img = await generateBackground(env, post.product, post.style, post.format === "story");
        if (!img) return bad("IA de imagem não configurada (OPENAI_API_KEY).", 409);
        const urlBg = await d.upload(`${brand.id}/${post.id}/fundo-${Date.now()}.png`, img, "image/png");
        const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { background: urlBg });
        return json({ post: saved });
      } catch (e) {
        return bad((e as Error).message, 502);
      }
    }
    if (parts[2] === "publicar" && req.method === "POST") {
      const b = await body<{ targets?: string[]; when?: string | null }>();
      // Regra: não duplicar. Destino já publicado neste post é ignorado...
      const asked = (b.targets ?? []).filter(isTarget);
      if (!asked.length) return bad("Escolha onde publicar.");
      const targets = asked.filter((t) => !post.publish_results?.[t]?.id);
      if (!targets.length) return bad(`Já publicado em: ${asked.map((t) => TARGETS[t]).join(" e ")}.`, 409);
      // ...e o mesmo produto não sai de novo na mesma rede em 7 dias (outro post)
      const since = new Date(Date.now() - 7 * 86400_000).toISOString();
      const twins = await d.select<Post>("studio_posts", `select=id,publish_results&brand_id=eq.${brand.id}&product_ref=eq.${encodeURIComponent(post.product_ref)}&id=neq.${post.id}&published_at=gte.${since}`);
      const dup = targets.filter((t) => twins.some((x) => x.publish_results?.[t]?.id));
      if (dup.length) return bad(`Este produto já foi publicado nos últimos 7 dias em: ${dup.map((t) => TARGETS[t]).join(" e ")}.`, 409);
      if (!metaConfigured(env)) return bad("Conecte a Meta primeiro (Configurações).", 409);
      if (!post.images.length || !["aprovado", "agendado", "erro"].includes(post.status)) return bad("Aprove o post antes de publicar.", 409);
      // Reels sem vídeo: pede o vídeo ao GitHub e deixa na fila; publica sozinho assim que o vídeo chegar (PUT /video)
      if (post.format === "reels" && !post.video_url) {
        const at = b.when && Date.parse(b.when) > Date.now() ? new Date(Date.parse(b.when)).toISOString() : new Date().toISOString();
        const r = await dispatchWorkflow(env, "studio-auto.yml", { post_id: post.id });
        if (r !== "ok") return bad(`Não consegui pedir o vídeo ao GitHub: ${r}`, 502);
        const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { status: "agendado", targets, scheduled_at: at, error: REEL_WAIT });
        return json({ post: saved });
      }
      if (b.when) {
        const at = Date.parse(b.when);
        if (Number.isNaN(at)) return bad("Data inválida.");
        if (at > Date.now() + 60_000) {
          const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { status: "agendado", targets, scheduled_at: new Date(at).toISOString(), error: null });
          return json({ post: saved });
        }
      }
      return json({ post: await publishPost(env, brand, post, targets) });
    }
    // Recriar: mesmo produto, tipo, formato e estilo, com o preço e o estoque de agora na loja (ex.: "o preço subiu").
    // O post antigo vai para descartado; o novo nasce como rascunho para você revisar e aprovar.
    if (parts[2] === "recriar" && req.method === "POST") {
      if (post.status === "publicado") return bad("Este post já foi publicado.", 409);
      const kind = post.kind ?? "oferta";
      try {
        const r = await createPost(env, brand, { link: kind === "cupons" ? undefined : post.product_ref, format: post.format, origin: "manual", style: post.style, kind });
        await d.update<Post>("studio_posts", `id=eq.${post.id}`, { status: "descartado" });
        return json(r, 201);
      } catch (e) {
        return bad((e as Error).message, (e as { status?: number }).status ?? 500);
      }
    }
    // Reels: o vídeo é gerado no GitHub Actions (scripts/auto-render.tsx); aqui pede a geração e recebe o MP4
    if (parts[2] === "video" && req.method === "POST") {
      if (post.format !== "reels") return bad("Só posts no formato Reels têm vídeo.", 409);
      const r = await dispatchWorkflow(env, "studio-auto.yml", { post_id: post.id });
      return r === "ok" ? json({ ok: true }) : bad(r, 502);
    }
    if (parts[2] === "video" && req.method === "PUT") {
      const buf = await req.arrayBuffer();
      if (buf.byteLength > 50_000_000) return bad("Vídeo grande demais", 413);
      const url = await d.upload(`${brand.id}/${post.id}/reel-${Date.now()}.mp4`, buf, "video/mp4");
      const videoErr = !!post.error && /vídeo do Reels/i.test(post.error);
      const changes: Partial<Post> = { video_url: url };
      // aviso "o vídeo ainda não foi gerado" de uma tentativa anterior não vale mais
      if (videoErr) changes.error = null;
      if (videoErr && post.status === "erro" && !Object.values(post.publish_results ?? {}).some((r) => r?.id)) {
        changes.status = "aprovado";
        changes.publish_results = {};
      }
      const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, changes);
      // estava na fila esperando o vídeo (Publicar sem vídeo) e já passou da hora: publica agora
      if (saved && saved.status === "agendado" && saved.scheduled_at && Date.parse(saved.scheduled_at) <= Date.now() + 60_000 && metaConfigured(env)) {
        return json({ post: await publishPost(env, brand, saved, saved.targets?.length ? saved.targets : ["instagram", "facebook"]) });
      }
      return json({ post: saved });
    }
    if (parts[2] === "imagens" && parts[3] && req.method === "PUT") {
      const n = Number(parts[3]);
      if (!Number.isInteger(n) || n < 0 || n > 9) return bad("índice inválido");
      const buf = await req.arrayBuffer();
      if (buf.byteLength > 8_000_000) return bad("Imagem grande demais", 413);
      // JPEG para o Instagram (só aceita JPEG); PNG continua aceito para baixar
      const jpeg = (req.headers.get("content-type") ?? "").includes("jpeg");
      const publicUrl = await d.upload(`${brand.id}/${post.id}/${n + 1}.${jpeg ? "jpg" : "png"}`, buf, jpeg ? "image/jpeg" : "image/png");
      const images = [...post.images];
      images[n] = `${publicUrl}?v=${Date.now()}`;
      const [saved] = await d.update<Post>("studio_posts", `id=eq.${post.id}`, { images: images.filter(Boolean) });
      return json({ post: saved });
    }
  }
  return bad("Rota não encontrada", 404);
}

/** Publica os posts agendados que já chegaram na hora. */
/** Aviso de um Reels que espera o vídeo para publicar (o painel mostra "gerando vídeo"). */
const REEL_WAIT = "Gerando o vídeo do Reels no GitHub (2 a 5 min). Ele é publicado sozinho assim que ficar pronto.";

async function publishDue(env: Env) {
  if (!metaConfigured(env)) return { skipped: "Meta não conectada" };
  const brand = await getBrand(env);
  const due = await db(env).select<Post>("studio_posts", `select=*&brand_id=eq.${brand.id}&status=eq.agendado&scheduled_at=lte.${new Date().toISOString()}&order=scheduled_at&limit=5`);
  const done: string[] = [];
  // preso em "publicando" (o Worker caiu no meio da publicação): vira erro com aviso, sem publicar de novo sozinho
  const stuck = await db(env).select<Post>("studio_posts", `select=id,publish_results&brand_id=eq.${brand.id}&status=eq.publicando&updated_at=lt.${new Date(Date.now() - 20 * 60_000).toISOString()}&limit=5`).catch(() => [] as Post[]);
  for (const p of stuck) {
    const ok = Object.entries(p.publish_results ?? {}).filter(([, r]) => r?.id).map(([t]) => TARGETS[t as Target]);
    await db(env).update("studio_posts", `id=eq.${p.id}`, {
      status: "erro",
      error: `A publicação parou no meio${ok.length ? ` (já saiu em: ${ok.join(", ")})` : ""}. Confira no Instagram e no Facebook se o post saiu antes de publicar de novo.`,
    });
    done.push(`${p.id}:preso`);
  }
  for (const p of due) {
    if (p.format === "reels" && !p.video_url) {
      // o vídeo é gerado no GitHub (2 a 5 min) e publica sozinho quando chega; se não veio em 45 min, avisa
      if (Date.now() - Date.parse(p.scheduled_at ?? p.created_at) > 45 * 60_000) {
        await db(env).update("studio_posts", `id=eq.${p.id}`, { status: "erro", error: "O vídeo do Reels não ficou pronto (o GitHub falhou ou atrasou). Clique em “Gerar vídeo” e publique de novo." });
        done.push(`${p.id}:sem vídeo`);
      }
      continue;
    }
    done.push(`${p.id}:${(await publishPost(env, brand, p, p.targets.length ? p.targets : ["instagram"])).status}`);
  }
  return { done };
}

/** Ciclo do "variado" (a partir do 2º horário do dia; o 1º é sempre oferta, o da KaBuM). */
const VARIED: PostKind[] = ["comparar-lojas", "oferta", "comparar-modelos"];

/**
 * Tipo do post de cada horário:
 *  - horário com tipo fixo (Oferta, Comparar lojas, Comparar modelos ou Cupons) usa o tipo;
 *  - "variado" (padrão): o 1º horário do dia é oferta e os outros alternam comparar lojas, oferta e
 *    comparar modelos, girando a cada dia. Cupons só saem onde você escolheu "Cupons" (não há mais "dia dos cupons").
 */
function slotKind(_brand: Brand, slots: AutoSlot[], i: number): PostKind {
  const now = new Date(Date.now() - 3 * 3600_000);
  const on = slots.map((x, n) => ({ ...x, n })).filter((x) => x.enabled);
  const k = slots[i]?.kind ?? "variado";
  if (k !== "variado") return k;
  if (on[0]?.n === i) return "oferta";
  const day = Math.floor(now.getTime() / 86400_000);
  return VARIED[(day + i) % VARIED.length]!;
}


/** Modo automático: na hora configurada (BRT), cria os posts do dia e deixa aguardando aprovação. */
async function autoRun(env: Env, force = false): Promise<{ skipped?: string; created?: string[]; error?: string }> {
  const brand = await getBrand(env);
  if (!brand.auto?.enabled && !force) return { skipped: "automático desligado" };
  const slots = autoSlots(brand.auto);
  const created: string[] = [];
  let error: string | undefined;
  const make = async (format: Format, slot: number | null, autoPublish: boolean, kind: PostKind = "oferta", alsoStory = false, store?: string) => {
    // se o tipo pedido não tiver candidato (ex.: nenhum produto com diferença entre lojas), vira oferta simples
    for (const k of kind === "oferta" ? (["oferta"] as const) : ([kind, "oferta"] as const)) {
      try {
        const { post } = await createPost(env, brand, { auto: true, format, origin: "auto", slot, autoPublish, kind: k, alsoStory, store });
        created.push(post.id);
        return;
      } catch (e) {
        console.error("[studio] auto", k, e);
        error = (e as Error).message;
      }
    }
  };
  // "Rodar agora": 1 post de teste, que sempre espera a sua aprovação
  if (force) {
    await make(slots[0]?.format ?? "feed", null, false);
    if (created.length) await dispatchWorkflow(env, "studio-auto.yml");
    return { created, error };
  }
  const hourBrt = (new Date().getUTCHours() + 21) % 24;
  const due = slots.map((s, i) => ({ ...s, i })).filter((s) => s.enabled && s.hour === hourBrt);
  if (!due.length) return { skipped: `nenhum horário às ${hourBrt}h` };
  const today = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  for (const s of due) {
    const already = await db(env).select<{ id: string }>("studio_posts", `select=id&brand_id=eq.${brand.id}&origin=eq.auto&auto_slot=eq.${s.i}&created_at=gte.${today}T03:00:00Z&limit=1`);
    if (already.length) continue;
    // plano da semana: a célula de hoje pode mudar o tipo e o formato, ou desligar este horário
    const cell = brand.auto.week?.[String(new Date(Date.now() - 3 * 3600_000).getUTCDay())]?.[s.i];
    if (cell?.kind === "off") continue;
    const fmt = cell?.format ?? s.format;
    const alsoStory = fmt === "reels" && (cell?.format ? !!cell.story : !!s.story);
    await make(fmt, s.i, s.publish, cell && cell.kind !== "variado" ? cell.kind : slotKind(brand, slots, s.i), alsoStory, s.store);
  }
  // a arte e o "aprovar e publicar sozinho" ficam com o GitHub Actions (scripts/auto-render.tsx),
  // acionado aqui na hora: o agendamento do próprio GitHub atrasa horas
  if (created.length) await dispatchWorkflow(env, "studio-auto.yml");
  return { created, error };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(req, env, url);
      } catch (e) {
        console.error("[studio]", e);
        return bad("Erro interno: " + (e as Error).message, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(_c, env, ctx) {
    ctx.waitUntil(autoRun(env).then((r) => console.log("[studio] auto", JSON.stringify(r))));
    ctx.waitUntil(publishDue(env).then((r) => console.log("[studio] agendados", JSON.stringify(r))));
    ctx.waitUntil(getBrand(env).then((b) => blogRun(env, b)).then((r) => r.startsWith("disparado") && console.log("[studio] blog", r)));
    ctx.waitUntil(dispatchRoutines(env).then((r) => r.length && console.log("[studio] rotinas", r.join(" · "))));
  },
} satisfies ExportedHandler<Env>;
