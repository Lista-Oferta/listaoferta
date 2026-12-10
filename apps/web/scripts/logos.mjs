/**
 * Pré-ajuste dos logos das lojas (rodar quando entrarem lojas novas):
 *   node apps/web/scripts/logos.mjs            → processa só lojas sem logo ajustado
 *   node apps/web/scripts/logos.mjs --all      → refaz todos
 *
 * Para cada loja com logo: baixa, corta as margens vazias (transparentes ou da cor do canto),
 * salva em public/logos/{slug}.webp e registra em src/data/logos.json:
 *   r = proporção largura/altura do logo já cortado (define o nível de encaixe em lib/logos.ts)
 *   t = fundo transparente
 *   l = logo branco (claro e sem cor) sobre fundo transparente → vai sobre a cor da marca, não sobre branco
 *   b = cor de fundo do logo (#rrggbb) quando ele tem fundo sólido colorido → o cartão usa a mesma cor
 * Variáveis: SUPABASE_URL e SUPABASE_ANON_KEY (lidas de apps/web/.dev.vars se não estiverem no ambiente).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "public", "logos");
const MANIFEST = join(ROOT, "src", "data", "logos.json");
const ALL = process.argv.includes("--all");

const env = { ...process.env };
const devVars = join(ROOT, ".dev.vars");
if (existsSync(devVars)) {
  for (const line of readFileSync(devVars, "utf8").split(/\r?\n/)) {
    const m = line.match(/^(\w+)\s*=\s*"?([^"]*)"?$/);
    if (m && !env[m[1]]) env[m[1]] = m[2].trim();
  }
}
const { SUPABASE_URL, SUPABASE_ANON_KEY } = env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error("faltam SUPABASE_URL / SUPABASE_ANON_KEY");

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(dirname(MANIFEST), { recursive: true });
const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : {};

const res = await fetch(`${SUPABASE_URL}/rest/v1/stores?select=slug,name,logo_url&logo_url=not.is.null&order=slug`, {
  headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
});
if (!res.ok) throw new Error(`stores: HTTP ${res.status}`);
const stores = (await res.json()).filter((s) => ALL || !manifest[s.slug]);
console.log(`${stores.length} logos para ajustar`);

async function fit(s) {
  const r = await fetch(s.logo_url, { headers: { "User-Agent": "Mozilla/5.0 (ListaOferta logo fit)" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const input = Buffer.from(await r.arrayBuffer());

  // 0) Cor de fundo: os 4 cantos da imagem original, se forem opacos e parecidos
  const orig = await sharp(input, { density: 300 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => { const i = (y * orig.info.width + x) * orig.info.channels; return [...orig.data.subarray(i, i + 4)]; };
  const W0 = orig.info.width - 1, H0 = orig.info.height - 1;
  const corners = [px(0, 0), px(W0, 0), px(0, H0), px(W0, H0)];
  const same = corners.every((c) => c[3] > 230 && Math.abs(c[0] - corners[0][0]) + Math.abs(c[1] - corners[0][1]) + Math.abs(c[2] - corners[0][2]) < 30);
  const [cr, cg, cb] = corners[0];
  const nearWhite = cr > 235 && cg > 235 && cb > 235;
  const bg = same && !nearWhite ? `#${[cr, cg, cb].map((v) => v.toString(16).padStart(2, "0")).join("")}` : undefined;

  // 1) Corta margens: usa o pixel do canto como fundo (transparente ou cor sólida)
  const base = sharp(input, { density: 300 }).ensureAlpha();
  const trimmed = await base.trim({ threshold: 18 }).png().toBuffer({ resolveWithObject: true });
  let { width: w, height: h } = trimmed.info;
  let img = trimmed.data;
  if (w < 8 || h < 8) throw new Error("logo vazio depois do corte");

  // 2) Um respiro mínimo (2%) para não encostar na borda ao escalar
  const pad = Math.max(1, Math.round(Math.max(w, h) * 0.02));
  img = await sharp(img).extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
  w += pad * 2;
  h += pad * 2;

  // 3) Analisa transparência e brilho dos pixels visíveis
  const { data, info } = await sharp(img).raw().toBuffer({ resolveWithObject: true });
  let transparent = 0, lum = 0, opaque = 0, sat = 0, ink = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    const a = data[i + 3];
    if (a < 40) { transparent++; continue; }
    opaque++;
    lum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const mx = Math.max(data[i], data[i + 1], data[i + 2]), mn = Math.min(data[i], data[i + 1], data[i + 2]);
    sat += mx ? (mx - mn) / mx : 0;
    if (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] < 180 || (mx && (mx - mn) / mx > 0.3)) ink++;
  }
  const t = transparent / (info.width * info.height) > 0.08;
  // branco de verdade: claro e sem cor (logo verde-claro não conta)
  // e vazado de verdade (retângulo branco com texto colorido não é logo branco)
  // (retângulo branco com logo colorido dentro não conta: tem "tinta" escura/colorida)
  const l = t && opaque > 0 && lum / opaque > 215 && sat / opaque < 0.15 && ink / opaque < 0.02;

  // 4) Salva em tamanho de exibição (até 480×160)
  await sharp(img).resize({ width: 480, height: 160, fit: "inside", withoutEnlargement: true }).webp({ quality: 88, alphaQuality: 90 }).toFile(join(OUT_DIR, `${s.slug}.webp`));
  manifest[s.slug] = { r: Math.round((w / h) * 100) / 100, t, l, ...(bg ? { b: bg } : {}) };
}

let ok = 0, fail = 0;
const queue = [...stores];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) {
    try { await fit(s); ok++; } catch (e) { fail++; console.warn(`- ${s.slug}: ${e.message}`); }
  }
}));

const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(MANIFEST, JSON.stringify(sorted, null, 0).replace(/},"/g, '},\n"') + "\n");
console.log(`ajustados: ${ok}, falhas: ${fail}, total no manifesto: ${Object.keys(sorted).length}`);
