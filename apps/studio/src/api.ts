import type { Brand, Format, Post, StyleKey } from "../shared/types";

const KEY = "studio-token";
export const getToken = () => localStorage.getItem(KEY) ?? "";
export const setToken = (t: string) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY));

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
  brand: () => call<{ brand: Brand; ai: { copy: boolean; background: boolean } }>("marca"),
  saveBrand: (b: Partial<Brand>) => call<{ brand: Brand }>("marca", { method: "PUT", body: JSON.stringify(b) }),
  posts: (status?: string) => call<{ posts: Post[] }>(`posts${status ? `?status=${status}` : ""}`),
  post: (id: string) => call<{ post: Post }>(`posts/${id}`),
  create: (b: { link?: string; auto?: boolean; format: Format; style?: StyleKey }) => call<{ post: Post; copyBy: "ia" | "regras" }>("posts", { method: "POST", body: JSON.stringify(b) }),
  update: (id: string, b: Partial<Post>) => call<{ post: Post }>(`posts/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  regenCopy: (id: string) => call<{ post: Post; copyBy: "ia" | "regras" }>(`posts/${id}/textos`, { method: "POST" }),
  background: (id: string) => call<{ post: Post }>(`posts/${id}/fundo`, { method: "POST" }),
  uploadImage: (id: string, n: number, png: Blob) => call<{ post: Post }>(`posts/${id}/imagens/${n}`, { method: "PUT", body: png, headers: { "Content-Type": "image/png" } }),
};
