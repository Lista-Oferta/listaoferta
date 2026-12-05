import type { BlogConfig, BlogPostRow, Brand, Format, Post, PostKind, Social, StyleKey, Target } from "../shared/types";

const KEY = "studio-token";
export const getToken = () => localStorage.getItem(KEY) ?? "";
export const setToken = (t: string) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

export interface AmazonPick {
  asin: string;
  url: string;
  title: string;
  image: string | null;
  active: boolean;
  position: number;
  created_at: string;
}

export interface AiInfo {
  copy: boolean;
  background: boolean;
  providers?: { key: string; name: string; free: boolean; how: string; active: boolean }[];
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${getToken()}`, ...(init.body && !(init.body instanceof Blob) ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) },
  });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setToken("");
    location.reload();
  }
  if (!res.ok) throw new Error((j as { error?: string }).error ?? `Erro ${res.status}`);
  return j as T;
}

export const api = {
  brand: () => call<{ brand: Brand; ai: AiInfo }>("marca"),
  saveBrand: (b: Partial<Brand>) => call<{ brand: Brand }>("marca", { method: "PUT", body: JSON.stringify(b) }),
  amazon: () => call<{ picks: AmazonPick[] }>("amazon"),
  addAmazon: (b: { link: string; title: string; image?: string }) => call<{ pick: AmazonPick }>("amazon", { method: "POST", body: JSON.stringify(b) }),
  updateAmazon: (asin: string, b: Partial<Pick<AmazonPick, "active" | "title" | "image" | "position">>) => call<{ pick: AmazonPick }>(`amazon/${asin}`, { method: "PATCH", body: JSON.stringify(b) }),
  removeAmazon: (asin: string) => call<{ ok: true }>(`amazon/${asin}`, { method: "DELETE" }),
  posts: (status?: string) => call<{ posts: Post[] }>(`posts${status ? `?status=${status}` : ""}`),
  post: (id: string) => call<{ post: Post }>(`posts/${id}`),
  create: (b: { link?: string; auto?: boolean; format: Format; style?: StyleKey; kind?: PostKind }) => call<{ post: Post; copyBy: "ia" | "regras" }>("posts", { method: "POST", body: JSON.stringify(b) }),
  update: (id: string, b: Partial<Post>) => call<{ post: Post }>(`posts/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  regenCopy: (id: string) => call<{ post: Post; copyBy: "ia" | "regras" }>(`posts/${id}/textos`, { method: "POST" }),
  recreate: (id: string) => call<{ post: Post; copyBy: "ia" | "regras" }>(`posts/${id}/recriar`, { method: "POST" }),
  genVideo: (id: string) => call<{ ok: true }>(`posts/${id}/video`, { method: "POST" }),
  background: (id: string) => call<{ post: Post }>(`posts/${id}/fundo`, { method: "POST" }),
  uploadImage: (id: string, n: number, img: Blob) => call<{ post: Post }>(`posts/${id}/imagens/${n}`, { method: "PUT", body: img, headers: { "Content-Type": img.type || "image/png" } }),
  publish: (id: string, targets: Target[], when?: string | null) => call<{ post: Post }>(`posts/${id}/publicar`, { method: "POST", body: JSON.stringify({ targets, when }) }),
  autoRun: () => call<{ created?: string[] }>("auto/rodar", { method: "POST" }),
  meta: () => call<{ configured: boolean; social: Social }>("meta"),
  metaConnect: (page_id?: string) => call<{ configured: boolean; social: Social }>("meta/conectar", { method: "POST", body: JSON.stringify({ page_id }) }),
  blog: () => call<{ posts: BlogPostRow[]; config: BlogConfig }>("blog"),
  blogGenerate: (topic?: string) => call<{ ok: boolean }>("blog/gerar", { method: "POST", body: JSON.stringify({ topic }) }),
  blogStatus: (slug: string, status: BlogPostRow["status"]) => call<{ ok: boolean }>(`blog/${slug}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  metaGroup: (group_url: string) => call<{ configured: boolean; social: Social }>("meta/grupo", { method: "PUT", body: JSON.stringify({ group_url }) }),
};
