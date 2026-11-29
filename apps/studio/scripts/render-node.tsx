/**
 * Render no Node (sem navegador): os mesmos modelos de src/render → PNG.
 * Uso:  pnpm tsx scripts/render-node.tsx <postId> [pasta-saida] [estilo1,estilo2,...]
 * Serve para conferir as artes e, na fase do Instagram, para o "postar sozinho" (GitHub Actions/cron).
 * Lê SUPABASE_URL (padrão do projeto) e SUPABASE_SERVICE_ROLE_KEY de .dev.vars ou do ambiente.
 */
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { FORMATS, type Post, type StyleKey } from "../shared/types";
import { slides } from "../src/render/templates";

const require = createRequire(import.meta.url);
const vars: Record<string, string> = {};
if (existsSync(".dev.vars")) for (const l of readFileSync(".dev.vars", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0) vars[l.slice(0, i)] = l.slice(i + 1); }
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? vars.SUPABASE_SERVICE_ROLE_KEY;
const URL_ = process.env.SUPABASE_URL ?? "https://bcavddmyxkodslzhlnzl.supabase.co";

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

async function dataUrl(url: string | null) {
  if (!url) return null;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (listaoferta-studio)" } });
  if (!res.ok) return null;
  const type = res.headers.get("content-type") ?? "image/png";
  if (!/png|jpe?g/.test(type)) return null; // Satori no Node: só PNG/JPEG (o painel converte qualquer formato)
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}
const pngSize = (d: string) => { const b = Buffer.from(d.split(",")[1]!, "base64"); return b.readUInt32BE(16) / b.readUInt32BE(20); };

const [id, out = "out", stylesArg] = process.argv.slice(2);
if (!id || !KEY) throw new Error("uso: tsx scripts/render-node.tsx <postId> [saida] [estilos] (precisa de SUPABASE_SERVICE_ROLE_KEY)");
const h = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const [post] = (await (await fetch(`${URL_}/rest/v1/studio_posts?id=eq.${id}&select=*`, { headers: h })).json()) as Post[];
if (!post) throw new Error("post não encontrado");
const [brand] = (await (await fetch(`${URL_}/rest/v1/studio_brands?id=eq.${post.brand_id}&select=*`, { headers: h })).json()) as { name: string; handle: string; logo_url: string; logo_dark_url: string }[];

const [image, logo, logoDark, background] = await Promise.all([dataUrl(post.product.image), dataUrl(brand!.logo_url), dataUrl(brand!.logo_dark_url), dataUrl(post.background)]);
mkdirSync(out, { recursive: true });
const styles = (stylesArg?.split(",") ?? [post.style]) as StyleKey[];
const { width, height } = FORMATS[post.format];
for (const style of styles) {
  const els = slides({ format: post.format, style, colors: post.colors, copy: post.copy, image, logo, logoDark, logoRatio: logo ? pngSize(logo) : 5.7, handle: brand!.handle, brandName: brand!.name, background });
  for (let n = 0; n < els.length; n++) {
    const svg = await satori(els[n]!, { width, height, fonts: FONTS });
    const png = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
    const file = join(out, `${post.format}-${style}${els.length > 1 ? `-${n + 1}` : ""}.png`);
    writeFileSync(file, png);
    console.log(file);
  }
}
