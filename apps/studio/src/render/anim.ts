/**
 * Animação do Reels: os mesmos modelos de arte recebem o tempo do quadro (i.anim.t, em segundos) e cada
 * elemento calcula opacidade e posição. Sem i.anim (feed, story, carrossel), tudo fica parado: fx() devolve {}.
 * O vídeo é montado quadro a quadro em scripts/reel-video.ts (Satori → PNG → ffmpeg).
 */
import type { CSSProperties } from "react";

export interface Anim {
  /** tempo do quadro, em segundos */
  t: number;
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
/** passa um pouco do ponto e volta (efeito "mola") */
const easeBack = (x: number) => {
  const c = 1.6;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};

export type Motion = "up" | "down" | "left" | "right" | "pop" | "fade";

/** Estilo de entrada de um elemento: começa em `start` (s), dura `dur` (s). */
export function fx(anim: Anim | undefined, start: number, motion: Motion = "up", dur = 0.5, dist = 60): CSSProperties {
  if (!anim) return {};
  const p = clamp((anim.t - start) / dur);
  if (p >= 1) return {};
  const e = easeOut(p);
  const o = { opacity: e };
  switch (motion) {
    case "up":
      return { ...o, transform: `translateY(${(1 - e) * dist}px)` };
    case "down":
      return { ...o, transform: `translateY(${-(1 - e) * dist}px)` };
    case "left":
      return { ...o, transform: `translateX(${(1 - e) * dist}px)` };
    case "right":
      return { ...o, transform: `translateX(${-(1 - e) * dist}px)` };
    case "pop":
      return { opacity: clamp(p * 3), transform: `scale(${0.4 + 0.6 * easeBack(p)})` };
    default:
      return o;
  }
}

/** Movimento contínuo depois da entrada: flutuar (produto) ou pulsar (botão). */
export function idle(anim: Anim | undefined, kind: "float" | "pulse", from: number): CSSProperties {
  if (!anim || anim.t < from) return {};
  const s = anim.t - from;
  return kind === "float" ? { transform: `translateY(${-(1 - Math.cos(s * 2)) * 4}px)` } : { transform: `scale(${1 + Math.sin(s * 5) * 0.035})` };
}

/** Valor que "cai" de `from` para `to` entre start e start+dur (preço antigo → preço novo). */
export function countDown(anim: Anim | undefined, from: number, to: number, start: number, dur = 1): number {
  if (!anim) return to;
  const p = easeOut(clamp((anim.t - start) / dur));
  return from + (to - from) * p;
}

/** Junta estilos de transform (entrada + movimento contínuo). */
export function mix(...styles: CSSProperties[]): CSSProperties {
  const out: CSSProperties = {};
  const transforms: string[] = [];
  for (const s of styles) {
    if (s.transform) transforms.push(String(s.transform));
    if (s.opacity !== undefined) out.opacity = Math.min(Number(out.opacity ?? 1), Number(s.opacity));
  }
  if (transforms.length) out.transform = transforms.join(" ");
  return out;
}

/** Duração do Reels (s) e quadros por segundo. */
export const REEL_SECONDS = 9;
/** Até quando há animação (s): depois disso o vídeo segura o último quadro. */
export const REEL_ANIM_SECONDS = 5;
export const REEL_FPS = 30;
