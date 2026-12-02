/**
 * Troca/coloca as fotos de posts do blog já publicados (capa + fotos no meio do texto).
 *   Post do banco (blog automático): tsx scripts/blog-images.ts --slug=headset-gamer-barato --q="gamer,gaming"
 *   Post MDX (repositório):          tsx scripts/blog-images.ts --mdx=melhor-air-fryer --q="kitchen cooking,food"
 * --q = temas amplos em inglês, do preferido ao reserva. --dry-run mostra as fotos sem gravar.
 * Só a capa, com uma foto escolhida: --slug=... --only-cover --photo=https://cdn.stocksnap.io/... [--credit-url=https://stocksnap.io/photo/...]
 * Variáveis: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (PEXELS_API_KEY opcional).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { photoWebp, searchPhotos, storePhoto } from "./blog-photos";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DRY = process.argv.includes("--dry-run");
const env = (k: string) => (process.env[k] ?? "").replace(/[^\x21-\x7E]/g, "");
const SUPA = env("SUPABASE_URL").replace(/\/$/, "");
const KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const log = (...a: unknown[]) => console.log("[fotos]", ...a);
const queries = (arg("q") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ONLY_COVER = process.argv.includes("--only-cover");
const chosen = arg("photo");
if (!queries.length && !chosen) throw new Error('informe --q="tema amplo em inglês" ou --photo=URL');

// linha de foto em Markdown (o crédito pode ter parênteses, ex.: "StockSnap (CC0)")
const IMG_LINE = /^!\[[^\]]*\]\(.*\)\s*$/;
const cap = (c: string) => c.replace(/"/g, "");

const photos = chosen
  ? [{ url: chosen, alt: "", credit: /stocksnap/.test(chosen) ? "StockSnap (CC0)" : "Banco de imagens", creditUrl: arg("credit-url") ?? chosen }]
  : await searchPhotos(queries, ONLY_COVER ? 1 : 3, log);
if (!photos.length) throw new Error("nenhuma foto encontrada");
for (const p of photos) log(`${p.credit} · ${p.url}`);
if (DRY) process.exit(0);

const slug = arg("slug");
const mdx = arg("mdx");
const stamp = Date.now().toString(36);

if (slug) {
  // ---- post do banco
  const rest = (path: string, init: RequestInit = {}) =>
    fetch(`${SUPA}/rest/v1/${path}`, { ...init, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", ...(init.headers ?? {}) } });
  const [post] = (await (await rest(`blog_posts?slug=eq.${encodeURIComponent(slug)}&select=slug,body,title,keyword`)).json()) as { body: string; title: string; keyword: string }[];
  if (!post) throw new Error(`post ${slug} não encontrado`);
  const cover = await storePhoto(photos[0]!, `${slug}/${stamp}-capa.webp`, 1200, 630);
  if (!cover) throw new Error("não consegui baixar a foto da capa");
  if (ONLY_COVER) {
    const res = await rest(`blog_posts?slug=eq.${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: JSON.stringify({ cover, cover_alt: post.title.slice(0, 200), cover_credit: photos[0]!.credit, cover_credit_url: photos[0]!.creditUrl, updated_at: new Date().toISOString() }),
    });
    if (!res.ok) throw new Error(`PATCH ${res.status} ${await res.text()}`);
    log(`OK: ${slug} com capa nova`);
    process.exit(0);
  }
  const inline: string[] = [];
  for (const [n, ph] of photos.slice(1).entries()) {
    const url = await storePhoto(ph, `${slug}/${stamp}-${n + 1}.webp`, 1200, 675);
    if (url) inline.push(`![${post.keyword}: ${n === 0 ? "dicas para escolher" : "como economizar"}](${url} "Foto: ${cap(ph.credit)}")`);
  }
  // troca as fotos que já existem no texto; se faltar lugar, põe depois do 1º e do 4º subtítulo
  const lines = post.body.split("\n");
  let k = 0;
  const out = lines.map((l) => (IMG_LINE.test(l.trim()) ? (inline[k++] ?? "") : l));
  if (k === 0 && inline.length) {
    const h2 = out.map((l, i) => (l.startsWith("## ") ? i : -1)).filter((i) => i >= 0);
    [h2[1], h2[4]].forEach((at, j) => at && inline[j] && out.splice(at + (j ? 1 : 0), 0, inline[j]!, ""));
  }
  const res = await rest(`blog_posts?slug=eq.${encodeURIComponent(slug)}`, {
    method: "PATCH",
    body: JSON.stringify({ cover, cover_alt: post.title.slice(0, 200), cover_credit: photos[0]!.credit, cover_credit_url: photos[0]!.creditUrl, body: out.join("\n").replace(/\n{3,}/g, "\n\n") }),
  });
  if (!res.ok) throw new Error(`PATCH ${res.status} ${await res.text()}`);
  log(`OK: ${slug} com capa e ${inline.length} foto(s) no texto`);
} else if (mdx) {
  // ---- post MDX: fotos em apps/web/public/images/blog e cabeçalho do arquivo
  const web = resolve(process.cwd(), "../web");
  const file = `${web}/src/content/blog/${mdx}.mdx`;
  let src = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const save = async (i: number, w: number, h: number) => {
    const buf = await photoWebp(photos[i]!, w, h);
    if (!buf) return null;
    const name = i === 0 ? `${mdx}.webp` : `${mdx}-${i}.webp`;
    writeFileSync(`${web}/public/images/blog/${name}`, buf);
    return `/images/blog/${name}`;
  };
  const cover = await save(0, 1200, 630);
  if (!cover) throw new Error("não consegui baixar a capa");
  const [, fm = "", body = ""] = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const title = fm.match(/^title:\s*"?(.*?)"?$/m)?.[1] ?? mdx;
  const clean = fm.split("\n").filter((l) => !/^(cover|coverAlt|coverCredit|coverCreditUrl):/.test(l));
  clean.push(`cover: "${cover}"`, `coverAlt: "${title.replace(/"/g, "")}"`, `coverCredit: "${cap(photos[0]!.credit)}"`, `coverCreditUrl: "${photos[0]!.creditUrl}"`);
  let text = body.split("\n").filter((l) => !IMG_LINE.test(l.trim()) && !/^\*Foto: .*\*$/.test(l.trim())).join("\n");
  const one = photos[1] ? await save(1, 1200, 675) : null;
  if (one) {
    const h2 = text.split("\n").map((l, i) => (l.startsWith("## ") ? i : -1)).filter((i) => i >= 0);
    const at = h2[1] ?? h2[0];
    if (at != null) {
      const ls = text.split("\n");
      ls.splice(at, 0, `![${title.replace(/[[]]/g, "")}](${one})`, `*Foto: ${photos[1]!.credit}*`, "");
      text = ls.join("\n");
    }
  }
  src = `---\n${clean.join("\n")}\n---\n${text}`;
  writeFileSync(file, src);
  log(`OK: ${mdx}.mdx com capa${one ? " e 1 foto no texto" : ""}`);
}
