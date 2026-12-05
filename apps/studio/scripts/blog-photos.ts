/**
 * Fotos do blog (banco de imagens gratuito), em ordem de qualidade:
 *   1. StockSnap via Openverse (fotos profissionais, CC0, alta resolução) — sem chave
 *   2. Pexels (PEXELS_API_KEY, se houver)
 *   3. Openverse geral (licença de uso comercial)
 * Temas AMPLOS funcionam melhor ("gamer", "kitchen", "christmas gifts"); passe vários, do preferido ao reserva.
 * As fotos viram WebP (cortadas com foco no assunto) e vão para o Storage do Supabase (bucket "blog").
 */
import sharp from "sharp";

export interface Photo {
  url: string;
  alt: string;
  credit: string;
  creditUrl: string;
}

const UA = { "User-Agent": "listaoferta-blog/1.0" };
const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";

/** Baixa a foto (a StockSnap só entrega a versão de 960 px, e só para navegador vindo do site dela). */
async function download(url: string): Promise<Buffer | null> {
  const headers = /stocksnap\.io/.test(url) ? { "User-Agent": BROWSER, Referer: "https://stocksnap.io/" } : UA;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!res?.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** Corta no formato pedido com foco no assunto, sem esticar além do tamanho original (evita foto borrada). */
async function toWebp(buf: Buffer, w: number, h: number) {
  const img = sharp(buf).rotate();
  const meta = await img.metadata();
  const scale = Math.min(1, (meta.width ?? w) / w, (meta.height ?? h) / h);
  return img.resize(Math.round(w * scale), Math.round(h * scale), { fit: "cover", position: "attention" }).webp({ quality: 82 }).toBuffer();
}
const env = (k: string) => (process.env[k] ?? "").replace(/[^\x21-\x7E]/g, "");

interface OvResult { url: string; title: string; creator?: string; foreign_landing_url: string; license: string; source: string; width?: number; height?: number }

async function openverse(query: string, sources?: string): Promise<Photo[]> {
  const qs = new URLSearchParams({ q: query, page_size: "20", mature: "false", ...(sources ? { source: sources } : { license_type: "commercial" }) });
  const r = await fetch(`https://api.openverse.org/v1/images/?${qs}`, { headers: UA }).catch(() => null);
  if (!r?.ok) return [];
  const j = (await r.json()) as { results?: OvResult[] };
  return (j.results ?? [])
    .filter((p) => (p.width ?? 0) >= 1600 && (p.height ?? 0) > 0 && (p.width ?? 0) / (p.height ?? 1) >= 1.3 && /^https:\/\//.test(p.url))
    .map((p) => ({
      url: p.url,
      alt: p.title,
      credit: p.source === "stocksnap" ? "StockSnap (CC0)" : `${p.creator ?? "Autor"} (${p.license.toUpperCase()}) via Openverse`,
      creditUrl: p.foreign_landing_url,
    }));
}

async function pexels(query: string): Promise<Photo[]> {
  const key = env("PEXELS_API_KEY");
  if (!key) return [];
  const r = await fetch(`https://api.pexels.com/v1/search?${new URLSearchParams({ query, per_page: "15", orientation: "landscape" })}`, { headers: { Authorization: key } }).catch(() => null);
  if (!r?.ok) return [];
  const j = (await r.json()) as { photos?: { src: { large2x: string }; alt: string; photographer: string; photographer_url: string; width: number }[] };
  return (j.photos ?? []).filter((p) => p.width >= 1600).map((p) => ({ url: p.src.large2x, alt: p.alt, credit: `${p.photographer} / Pexels`, creditUrl: p.photographer_url }));
}

/** Chaves que identificam a foto para não repetir: a URL da imagem e, fora da Pexels, a página da foto. */
export function photoKeys(p: Photo): string[] {
  const keys = [p.url.split("?")[0]!];
  // na Pexels o creditUrl é a página do fotógrafo (não da foto): não serve para identificar a foto
  if (p.creditUrl && !/pexels\.com/.test(p.creditUrl)) keys.push(p.creditUrl.split("?")[0]!);
  return keys;
}

/**
 * Até n fotos para os temas (do mais específico ao mais amplo), sem repetir entre si nem com `used`
 * (fotos já usadas em outros posts do blog). Se não houver fotos novas suficientes, usa as que achar.
 */
export async function searchPhotos(queries: string[], n: number, log: (s: string) => void = () => {}, used: Set<string> = new Set()): Promise<Photo[]> {
  const out: Photo[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const add = (list: Photo[]) => {
    for (const p of list) {
      if (out.length >= n || seen.has(p.url)) continue;
      seen.add(p.url);
      if (photoKeys(p).some((k) => used.has(k))) {
        skipped++;
        continue;
      }
      out.push(p);
    }
  };
  // só os temas pedidos (encurtar dá errado: "french fries" → "french" traz café francês)
  // "football" em inglês dos EUA é futebol americano: o nosso futebol é "soccer"
  const tries = [...new Set(queries.map((q) => q.trim().toLowerCase().replace(/\bfootball\b/g, "soccer")).filter(Boolean))];
  for (const source of ["stocksnap", "pexels", "openverse"] as const) {
    for (const q of tries) {
      if (out.length >= n) {
        if (skipped) log(`fotos: ${skipped} já usada(s) em outros posts, puladas`);
        return out;
      }
      const found = source === "stocksnap" ? await openverse(q, "stocksnap") : source === "pexels" ? await pexels(q) : await openverse(q);
      if (found.length) log(`fotos: ${found.length} em ${source} para "${q}"`);
      add(found);
    }
  }
  if (skipped) log(`fotos: ${skipped} já usada(s) em outros posts, puladas`);
  return out;
}

/** Baixa, corta (foco automático no assunto), converte para WebP e envia ao Storage. Devolve a URL pública. */
export async function storePhoto(photo: Photo, path: string, w: number, h: number, dry = false): Promise<string | null> {
  const buf = await download(photo.url);
  if (!buf) return null;
  const webp = await toWebp(buf, w, h);
  if (dry) return photo.url;
  const supa = env("SUPABASE_URL").replace(/\/$/, "");
  const up = await fetch(`${supa}/storage/v1/object/blog/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "image/webp", "x-upsert": "true", "Cache-Control": "max-age=31536000" },
    body: new Uint8Array(webp),
  });
  if (!up.ok) throw new Error(`storage ${up.status} ${await up.text()}`);
  return `${supa}/storage/v1/object/public/blog/${path}`;
}

/** Mesma coisa, mas devolve o WebP (para salvar no repositório, posts MDX). */
export async function photoWebp(photo: Photo, w: number, h: number): Promise<Buffer | null> {
  const buf = await download(photo.url);
  return buf ? toWebp(buf, w, h) : null;
}
