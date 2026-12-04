/**
 * Render no Node (sem navegador), com os MESMOS modelos do editor (src/render/templates.tsx):
 * modelo → SVG (Satori) → PNG (resvg) → JPEG (sharp). Usado pelo automático (scripts/auto-render.tsx).
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp from "sharp";
import { extraImageUrls, FORMATS, type Brand, type Post } from "../shared/types";
import { slides } from "../src/render/templates";

const require = createRequire(import.meta.url);
const font = (pkg: string, file: string) => readFileSync(require.resolve(`${pkg}/files/${file}`));
const FONTS = [
  { name: "Sora", data: font("@fontsource/sora", "sora-latin-400-normal.woff"), weight: 400 as const },
  { name: "Sora", data: font("@fontsource/sora", "sora-latin-700-normal.woff"), weight: 700 as const },
  { name: "Sora", data: font("@fontsource/sora", "sora-latin-800-normal.woff"), weight: 800 as const },
  { name: "Manrope", data: font("@fontsource/manrope", "manrope-latin-400-normal.woff"), weight: 400 as const },
  { name: "Manrope", data: font("@fontsource/manrope", "manrope-latin-600-normal.woff"), weight: 600 as const },
  { name: "Manrope", data: font("@fontsource/manrope", "manrope-latin-700-normal.woff"), weight: 700 as const },
  { name: "Playfair Display", data: font("@fontsource/playfair-display", "playfair-display-latin-400-normal.woff"), weight: 400 as const },
  { name: "Playfair Display", data: font("@fontsource/playfair-display", "playfair-display-latin-700-normal.woff"), weight: 700 as const },
].map((f) => ({ ...f, style: "normal" as const }));

/** Baixa qualquer imagem (JPEG, PNG, WebP, AVIF...) e devolve PNG em data URL (até 1400 px) + proporção. */
export async function loadImage(url: string | null): Promise<{ data: string; ratio: number } | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (listaoferta-studio)" }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok || !/^image\//.test(res.headers.get("content-type") ?? "image/")) return null;
    const { data, info } = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer({ resolveWithObject: true });
    return { data: `data:image/png;base64,${data.toString("base64")}`, ratio: info.width / info.height };
  } catch {
    return null;
  }
}

/** Gera as artes do post em JPEG (uma por slide). Falha se a foto do produto não carregar. */
export async function renderPostJpegs(post: Post, brand: Pick<Brand, "name" | "handle" | "logo_url" | "logo_dark_url">): Promise<Buffer[]> {
  const [image, logo, logoDark, background] = await Promise.all([
    loadImage(post.product.image),
    loadImage(brand.logo_url),
    loadImage(brand.logo_dark_url),
    loadImage(post.background),
  ]);
  // cupons da semana não têm produto (só logos das lojas)
  if (!image && (post.kind ?? "oferta") !== "cupons") throw new Error("a foto do produto não carregou");
  // fotos dos modelos e logos das lojas (comparar modelos, comparar lojas, cupons)
  const urls = extraImageUrls(post);
  const loaded = await Promise.all(urls.map((u) => loadImage(u)));
  const assets = Object.fromEntries(urls.map((u, n) => [u, loaded[n]?.data ?? null]));
  if (post.kind === "comparar-modelos" && (post.extra?.models ?? []).some((m) => m.image && !assets[m.image])) throw new Error("a foto do produto não carregou (modelo comparado)");
  const { width, height } = FORMATS[post.format];
  const els = slides({
    format: post.format,
    style: post.style,
    colors: post.colors,
    copy: post.copy,
    image: image?.data ?? null,
    logo: logo?.data ?? null,
    logoDark: logoDark?.data ?? null,
    logoRatio: (logo ?? logoDark)?.ratio ?? 5.7,
    handle: brand.handle,
    brandName: brand.name,
    background: background?.data ?? null,
    kind: post.kind ?? "oferta",
    extra: post.extra,
    offers: post.product.offers,
    assets,
  });
  const out: Buffer[] = [];
  for (const el of els) {
    const svg = await satori(el, { width, height, fonts: FONTS });
    const png = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
    // JPEG com fundo branco por baixo (o Instagram só aceita JPEG)
    out.push(await sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality: 92 }).toBuffer());
  }
  return out;
}
