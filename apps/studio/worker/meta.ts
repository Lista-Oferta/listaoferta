/**
 * Publicação na Meta (Graph API): Instagram (conta profissional ligada à Página) e Página do Facebook.
 *
 * Token: META_ACCESS_TOKEN = token permanente de um "usuário do sistema" do Gerenciador de Negócios, com
 * pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish
 * e business_management. A Página e o Instagram precisam estar atribuídos a esse usuário do sistema.
 *
 * Grupos do Facebook: a Meta removeu a API de grupos em abril de 2024. Não há como publicar por aqui.
 *
 * Instagram: as imagens precisam ser JPEG em URL pública (Storage do Supabase).
 *   feed       → 1 container com image_url + caption → media_publish
 *   story      → container media_type=STORIES → media_publish (legenda não aparece em story)
 *   carrossel  → 1 container por imagem (is_carousel_item) → container CAROUSEL → media_publish
 */
import { clean, type Env } from "./env";
import type { Format, PublishResult, Social } from "../shared/types";

const DEFAULT_VERSION = "v25.0";

export class MetaError extends Error {
  constructor(message: string, readonly code?: number) {
    super(message);
  }
}

export const metaConfigured = (env: Env) => !!clean(env.META_ACCESS_TOKEN);

function base(env: Env) {
  return `https://graph.facebook.com/${clean(env.META_GRAPH_VERSION) ?? DEFAULT_VERSION}`;
}

/** Chamada à Graph API. Parâmetros vão no corpo (POST) para o token não aparecer em URL/log. */
async function graph<T>(env: Env, path: string, params: Record<string, string> = {}, opts: { method?: "GET" | "POST"; token?: string } = {}): Promise<T> {
  const token = opts.token ?? clean(env.META_ACCESS_TOKEN);
  if (!token) throw new MetaError("Meta não conectada (falta META_ACCESS_TOKEN).");
  const method = opts.method ?? "GET";
  const body = new URLSearchParams({ ...params, access_token: token });
  const url = method === "GET" ? `${base(env)}/${path}?${body}` : `${base(env)}/${path}`;
  const res = await fetch(url, method === "GET" ? {} : { method, body });
  const j = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number; error_user_msg?: string } } & T;
  if (!res.ok || j.error) {
    const e = j.error ?? {};
    throw new MetaError(`Meta: ${e.error_user_msg || e.message || `HTTP ${res.status}`}`, e.code);
  }
  return j;
}

/** Descobre a Página e o Instagram ligados ao token (o 1º da lista, ou o page_id informado). */
export async function discover(env: Env, pageId?: string): Promise<Social> {
  const { data } = await graph<{ data: { id: string; name: string; instagram_business_account?: { id: string; username?: string } }[] }>(
    env,
    "me/accounts",
    { fields: "id,name,instagram_business_account{id,username}", limit: "50" },
  );
  if (!data?.length) throw new MetaError("O token não tem nenhuma Página. Atribua a Página ao usuário do sistema no Gerenciador de Negócios.");
  const page = (pageId && data.find((p) => p.id === pageId)) || data.find((p) => p.instagram_business_account) || data[0]!;
  return {
    page_id: page.id,
    page_name: page.name,
    ig_user_id: page.instagram_business_account?.id,
    ig_username: page.instagram_business_account?.username,
    checked_at: new Date().toISOString(),
  };
}

/** Token da Página (necessário para publicar na Página). */
async function pageToken(env: Env, pageId: string) {
  const { access_token } = await graph<{ access_token?: string }>(env, pageId, { fields: "access_token" });
  if (!access_token) throw new MetaError("Sem permissão de publicar na Página (pages_manage_posts).");
  return access_token;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera o container do Instagram ficar pronto (a Meta baixa e processa a imagem; vídeo demora mais). */
async function waitReady(env: Env, containerId: string, video = false) {
  // cada consulta conta no limite de 50 subrequisições por chamada do Worker (plano grátis): poucas consultas,
  // com espera crescente (vídeo: ~2,5 min em 10 consultas; imagem: ~40 s em 8). O Reels + Story usa duas esperas.
  const waits = video ? [6, 8, 10, 12, 15, 15, 20, 20, 20, 20] : [1, 2, 3, 4, 5, 6, 8, 10];
  for (const w of waits) {
    await sleep(w * 1000);
    const { status_code, status } = await graph<{ status_code?: string; status?: string }>(env, containerId, { fields: "status_code,status" });
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new MetaError(`Instagram recusou ${video ? "o vídeo" : "a imagem"}: ${status ?? status_code}`);
  }
  throw new MetaError(`Instagram demorou demais para processar ${video ? "o vídeo" : "a imagem"}. Tente de novo.`);
}

const assertJpeg = (urls: string[]) => {
  if (!urls.length) throw new MetaError("O post não tem imagens. Aprove o post para gerar as imagens.");
  if (urls.some((u) => !/\.jpe?g(\?|$)/i.test(u))) throw new MetaError("O Instagram só aceita JPEG. Aprove o post de novo para gerar as imagens em JPEG.");
};

export async function publishInstagram(env: Env, social: Social, format: Format, images: string[], caption: string, video?: string | null, alsoStory = false): Promise<PublishResult> {
  const ig = social.ig_user_id;
  if (!ig) throw new MetaError("Nenhuma conta do Instagram ligada à Página. Ligue o Instagram profissional à Página e conecte de novo.");
  let creation: string;
  if (format === "reels") {
    // Reels: vídeo MP4 público + capa (a 1ª imagem); também aparece no feed
    if (!video) throw new MetaError("O Reels não tem vídeo. Gere o vídeo antes de publicar.");
    ({ id: creation } = await graph<{ id: string }>(env, `${ig}/media`, { media_type: "REELS", video_url: video, caption, share_to_feed: "true", ...(images[0] ? { cover_url: images[0] } : {}) }, { method: "POST" }));
    await waitReady(env, creation, true);
    const { id } = await graph<{ id: string }>(env, `${ig}/media_publish`, { creation_id: creation }, { method: "POST" });
    const { permalink } = await graph<{ permalink?: string }>(env, id, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
    // Reels + Story: o mesmo vídeo também como Story (se falhar, o Reels continua publicado)
    let story: PublishResult["story"];
    if (alsoStory) {
      try {
        const { id: sc } = await graph<{ id: string }>(env, `${ig}/media`, { media_type: "STORIES", video_url: video }, { method: "POST" });
        await waitReady(env, sc, true);
        const { id: sid } = await graph<{ id: string }>(env, `${ig}/media_publish`, { creation_id: sc }, { method: "POST" });
        story = { id: sid };
      } catch (e) {
        story = { error: (e as Error).message };
      }
    }
    return { id, url: permalink, at: new Date().toISOString(), ...(story ? { story } : {}) };
  }
  assertJpeg(images);
  if (format === "carrossel" && images.length > 1) {
    const children: string[] = [];
    for (const image_url of images.slice(0, 10)) {
      const { id } = await graph<{ id: string }>(env, `${ig}/media`, { image_url, is_carousel_item: "true" }, { method: "POST" });
      children.push(id);
    }
    for (const c of children) await waitReady(env, c);
    ({ id: creation } = await graph<{ id: string }>(env, `${ig}/media`, { media_type: "CAROUSEL", children: children.join(","), caption }, { method: "POST" }));
  } else if (format === "story") {
    ({ id: creation } = await graph<{ id: string }>(env, `${ig}/media`, { media_type: "STORIES", image_url: images[0]! }, { method: "POST" }));
  } else {
    ({ id: creation } = await graph<{ id: string }>(env, `${ig}/media`, { image_url: images[0]!, caption }, { method: "POST" }));
  }
  await waitReady(env, creation);
  const { id } = await graph<{ id: string }>(env, `${ig}/media_publish`, { creation_id: creation }, { method: "POST" });
  const { permalink } = await graph<{ permalink?: string }>(env, id, { fields: "permalink" }).catch(() => ({ permalink: undefined }));
  return { id, url: permalink ?? (social.ig_username ? `https://www.instagram.com/${social.ig_username}/` : undefined), at: new Date().toISOString() };
}

export async function publishFacebook(env: Env, social: Social, format: Format, images: string[], video: string | null | undefined, alsoStory: boolean, caption: string): Promise<PublishResult> {
  const page = social.page_id;
  if (!page) throw new MetaError("Nenhuma Página conectada.");
  const token = await pageToken(env, page);
  if (format === "reels") {
    // Reels da Página: inicia o envio, a Meta baixa o vídeo pela URL (file_url) e publica
    if (!video) throw new MetaError("O Reels não tem vídeo. Gere o vídeo antes de publicar.");
    const { video_id } = await graph<{ video_id: string }>(env, `${page}/video_reels`, { upload_phase: "start" }, { method: "POST", token });
    const up = await fetch(`https://rupload.facebook.com/video-upload/${clean(env.META_GRAPH_VERSION) ?? DEFAULT_VERSION}/${video_id}`, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: video } });
    if (!up.ok) throw new MetaError(`Meta: envio do vídeo falhou (HTTP ${up.status})`);
    await graph(env, `${page}/video_reels`, { upload_phase: "finish", video_id, video_state: "PUBLISHED", description: caption }, { method: "POST", token });
    // Reels + Story: Story da Página com o mesmo vídeo (mesmo fluxo: início, envio pela URL, fim)
    let story: PublishResult["story"];
    if (alsoStory) {
      try {
        const { video_id: sv } = await graph<{ video_id: string }>(env, `${page}/video_stories`, { upload_phase: "start" }, { method: "POST", token });
        const su = await fetch(`https://rupload.facebook.com/video-upload/${clean(env.META_GRAPH_VERSION) ?? DEFAULT_VERSION}/${sv}`, { method: "POST", headers: { Authorization: `OAuth ${token}`, file_url: video } });
        if (!su.ok) throw new MetaError(`Meta: envio do vídeo do Story falhou (HTTP ${su.status})`);
        const r = await graph<{ post_id?: string }>(env, `${page}/video_stories`, { upload_phase: "finish", video_id: sv }, { method: "POST", token });
        story = { id: r.post_id ?? sv };
      } catch (e) {
        story = { error: (e as Error).message };
      }
    }
    return { id: video_id, url: `https://www.facebook.com/reel/${video_id}`, at: new Date().toISOString(), ...(story ? { story } : {}) };
  }
  if (!images.length) throw new MetaError("O post não tem imagens. Aprove o post para gerar as imagens.");
  let postId: string;
  if (images.length > 1) {
    // várias fotos num post só: sobe sem publicar e anexa ao post
    const media: string[] = [];
    for (const url of images.slice(0, 10)) {
      const { id } = await graph<{ id: string }>(env, `${page}/photos`, { url, published: "false" }, { method: "POST", token });
      media.push(id);
    }
    const params: Record<string, string> = { message: caption };
    media.forEach((m, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: m })));
    ({ id: postId } = await graph<{ id: string }>(env, `${page}/feed`, params, { method: "POST", token }));
  } else {
    // story também vira foto no feed da Página (a arte vertical aparece inteira)
    const r = await graph<{ id: string; post_id?: string }>(env, `${page}/photos`, { url: images[0]!, message: caption }, { method: "POST", token });
    postId = r.post_id ?? r.id;
  }
  void format;
  return { id: postId, url: `https://www.facebook.com/${postId}`, at: new Date().toISOString() };
}
