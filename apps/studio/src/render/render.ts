/** Render no navegador: modelo (React) → SVG (Satori) → PNG (canvas). */
import satori from "satori";
import soraRegular from "@fontsource/sora/files/sora-latin-400-normal.woff?url";
import soraBold from "@fontsource/sora/files/sora-latin-700-normal.woff?url";
import soraXBold from "@fontsource/sora/files/sora-latin-800-normal.woff?url";
import manrope4 from "@fontsource/manrope/files/manrope-latin-400-normal.woff?url";
import manrope6 from "@fontsource/manrope/files/manrope-latin-600-normal.woff?url";
import manrope7 from "@fontsource/manrope/files/manrope-latin-700-normal.woff?url";
import playfair4 from "@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff?url";
import playfair7 from "@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff?url";
import { FORMATS } from "../../shared/types";
import { slides, type RenderInput } from "./templates";

type Weight = 400 | 600 | 700 | 800;
const FONT_FILES: [string, string, Weight][] = [
  ["Sora", soraRegular, 400],
  ["Sora", soraBold, 700],
  ["Sora", soraXBold, 800],
  ["Manrope", manrope4, 400],
  ["Manrope", manrope6, 600],
  ["Manrope", manrope7, 700],
  ["Playfair Display", playfair4, 400],
  ["Playfair Display", playfair7, 700],
];

let fontsPromise: Promise<{ name: string; data: ArrayBuffer; weight: Weight; style: "normal" }[]> | null = null;
const fonts = () =>
  (fontsPromise ??= Promise.all(FONT_FILES.map(async ([name, url, weight]) => ({ name, data: await (await fetch(url)).arrayBuffer(), weight, style: "normal" as const }))));

export async function renderSvgs(input: RenderInput): Promise<string[]> {
  const { width, height } = FORMATS[input.format];
  const f = await fonts();
  return Promise.all(slides(input).map((el) => satori(el, { width, height, fonts: f })));
}

/** SVG → imagem. JPEG (fundo branco por baixo) é o que o Instagram aceita; PNG para baixar. */
export async function svgToImage(svg: string, width: number, height: number, type: "image/png" | "image/jpeg" = "image/png"): Promise<Blob> {
  const img = new Image();
  img.decoding = "async";
  img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svg)));
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  if (type === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("falha ao gerar a imagem"))), type, 0.92));
}

export const svgToPng = (svg: string, width: number, height: number) => svgToImage(svg, width, height, "image/png");
export const svgToJpeg = (svg: string, width: number, height: number) => svgToImage(svg, width, height, "image/jpeg");

/** Busca uma imagem pelo proxy do Studio e devolve data URL (o Satori embute no SVG). */
export async function toDataUrl(url: string | null, token: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    const res = await fetch(`/api/img?u=${encodeURIComponent(url)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    // Normaliza para PNG (WebP/AVIF não são lidos pelo Satori) e limita a 1400px
    const bmp = await createImageBitmap(await res.blob());
    const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** Proporção (largura/altura) de uma imagem em data URL. */
export async function ratioOf(dataUrl: string | null, fallback = 5.7) {
  if (!dataUrl) return fallback;
  const img = new Image();
  img.src = dataUrl;
  try {
    await img.decode();
    return img.naturalWidth / img.naturalHeight || fallback;
  } catch {
    return fallback;
  }
}
