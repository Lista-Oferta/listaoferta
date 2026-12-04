/**
 * Reels: vídeo vertical animado (1080x1920, 30 qps, ~9 s) com os MESMOS modelos de arte do Studio.
 * Cada quadro é a arte com o tempo do quadro (src/render/anim.ts): produto sobe, chamada entra, preço "cai"
 * do valor antigo para o novo, lojas/cupons entram um a um, botão pulsa. Satori → PNG → ffmpeg (H.264 + AAC mudo).
 * ffmpeg: o do sistema (GitHub Actions já tem) ou o caminho em FFMPEG_PATH.
 */
import { execSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Brand, Post } from "../shared/types";
import { REEL_ANIM_SECONDS, REEL_FPS, REEL_SECONDS } from "../src/render/anim";
import sharp from "sharp";
import { prepareInput, renderPng } from "./node-render";

/**
 * Imagens leves para os quadros: cada quadro embute as imagens no SVG, e PNG de 1400 px deixa cada quadro com
 * vários MB (lento). Foto do produto vira JPEG de até 900 px (fundo branco); logos e outras, PNG de até 420 px.
 */
async function lighten(dataUrl: string | null, max: number, jpeg: boolean): Promise<string | null> {
  if (!dataUrl) return null;
  const buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  const img = sharp(buf).resize({ width: max, height: max, fit: "inside", withoutEnlargement: true });
  const out = jpeg ? await img.flatten({ background: "#ffffff" }).jpeg({ quality: 84 }).toBuffer() : await img.png({ compressionLevel: 9 }).toBuffer();
  return `data:image/${jpeg ? "jpeg" : "png"};base64,${out.toString("base64")}`;
}

function run(cmd: string, args: string[]) {
  return new Promise<void>((ok, fail) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg saiu com ${code}: ${err}`))));
  });
}

/** ffmpeg: FFMPEG_PATH, o do sistema ou, no GitHub Actions, instala na hora (só quando há Reels para gerar). */
function ffmpegPath(log: (s: string) => void) {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    execSync("ffmpeg -version", { stdio: "ignore" });
  } catch {
    if (!process.env.CI) throw new Error("ffmpeg não encontrado (instale ou defina FFMPEG_PATH)");
    log("instalando o ffmpeg…");
    execSync("sudo apt-get update -qq && sudo apt-get install -y -qq --no-install-recommends ffmpeg", { stdio: "ignore" });
  }
  return "ffmpeg";
}

/** Gera o MP4 do Reels. Devolve o vídeo e a capa (último quadro, em JPEG pelo chamador). */
export async function renderReelMp4(post: Post, brand: Pick<Brand, "name" | "handle" | "logo_url" | "logo_dark_url">, log: (s: string) => void = () => {}) {
  const raw = await prepareInput(post, brand);
  const assets = Object.fromEntries(await Promise.all(Object.entries(raw.assets ?? {}).map(async ([k, v]) => [k, await lighten(v, k.match(/logo|\.svg/i) ? 420 : 560, false)] as const)));
  const input = {
    ...raw,
    format: "reels" as const,
    image: await lighten(raw.image, 900, true),
    logo: await lighten(raw.logo, 420, false),
    logoDark: await lighten(raw.logoDark, 420, false),
    background: await lighten(raw.background, 1080, true),
    assets,
  };
  const dir = mkdtempSync(join(tmpdir(), "reel-"));
  try {
    // só os segundos com animação viram quadros; o resto do vídeo segura o último quadro (mais rápido de gerar)
    const total = REEL_ANIM_SECONDS * REEL_FPS;
    const started = Date.now();
    for (let f = 0; f < total; f++) {
      writeFileSync(join(dir, `f${String(f).padStart(4, "0")}.png`), await renderPng({ ...input, anim: { t: f / REEL_FPS } }));
      if (f === 9) log(`reels: 10 quadros em ${Math.round((Date.now() - started) / 100) / 10} s`);
    }
    log(`reels: ${total} quadros em ${Math.round((Date.now() - started) / 1000)} s`);
    const out = join(dir, "reel.mp4");
    await run(ffmpegPath(log), [
      "-y",
      "-framerate", String(REEL_FPS),
      "-i", join(dir, "f%04d.png"),
      // trilha de áudio muda (alguns players e a Meta preferem vídeo com áudio)
      "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
      // segura o último quadro até o fim do vídeo
      "-vf", `tpad=stop_mode=clone:stop_duration=${REEL_SECONDS - REEL_ANIM_SECONDS}`,
      "-t", String(REEL_SECONDS),
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-profile:v", "high",
      "-c:a", "aac", "-b:a", "128k",
      "-r", String(REEL_FPS),
      "-movflags", "+faststart",
      out,
    ]);
    return { video: readFileSync(out), cover: await renderPng({ ...input, anim: { t: REEL_ANIM_SECONDS } }) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
