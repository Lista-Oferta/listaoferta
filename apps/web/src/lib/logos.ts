/**
 * Encaixe dos logos das lojas em caixas (faixas de lojas, cupons...).
 * Os logos são pré-ajustados por scripts/logos.mjs: margens vazias cortadas, cópia em /logos/{slug}.webp
 * e proporção em src/data/logos.json. Aqui ficam as regras em níveis, pela proporção do logo:
 *
 *   nível       proporção (L/A)   regra
 *   faixa       ≥ 3,2             ocupa a largura (88%), altura até 74%
 *   horizontal  2 a 3,2           altura 58%
 *   retangular  1,25 a 2          altura 68%
 *   quadrado    0,8 a 1,25        altura 80%
 *   vertical    < 0,8             altura 86%
 *
 * Assim logos largos não ficam minúsculos e logos quadrados não ficam gigantes: peso visual parecido.
 * Logo claro (branco) com fundo transparente ganha caixa escura (não escurecer o logo: vira silhueta preta).
 */
import manifest from "../data/logos.json";

interface Fit {
  r: number;
  t: boolean;
  l: boolean;
  /** cor de fundo do logo (logo com fundo sólido colorido) */
  b?: string;
}
const FITS = manifest as Record<string, Fit>;

export const LOGO_LEVELS = [
  { name: "faixa", min: 3.2, style: "width:88%;height:auto;max-height:74%" },
  { name: "horizontal", min: 2, style: "height:58%;width:auto;max-width:88%" },
  { name: "retangular", min: 1.25, style: "height:68%;width:auto;max-width:84%" },
  { name: "quadrado", min: 0.8, style: "height:80%;width:auto;max-width:74%" },
  { name: "vertical", min: 0, style: "height:86%;width:auto;max-width:62%" },
] as const;

const FALLBACK = "max-height:78%;max-width:86%;width:auto;height:auto";

export interface LogoFit {
  src: string;
  style: string;
  /** nível aplicado (ou "original" quando o logo não foi pré-ajustado) */
  level: string;
  /** logo branco sobre transparente: usar caixa escura */
  light: boolean;
  transparent: boolean;
  /** cor de fundo própria do logo, se houver */
  bg?: string;
}

/** `slug` da loja e a URL original do logo (usada se ainda não houver versão ajustada). */
export function logoFit(slug: string | null | undefined, url: string): LogoFit {
  const f = slug ? FITS[slug] : undefined;
  if (!f) return { src: url, style: `${FALLBACK};object-fit:contain`, level: "original", light: false, transparent: false };
  const lv = LOGO_LEVELS.find((x) => f.r >= x.min) ?? LOGO_LEVELS[LOGO_LEVELS.length - 1];
  return { src: `/logos/${slug}.webp`, style: `${lv.style};object-fit:contain`, level: lv.name, light: f.l, transparent: f.t, bg: f.b };
}

const DARK = "#03183A";
const isDark = (hex: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return false;
  const [r, g, b] = [m[1], m[2], m[3]].map((x) => parseInt(x!, 16));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 140;
};

/**
 * Cor do cartão atrás do logo:
 *  - logo com fundo colorido próprio → a mesma cor (o logo "continua" no cartão);
 *  - logo branco (vazado) → cor da marca, se for escura; senão azul-marinho;
 *  - o resto → branco puro.
 */
export function logoCardBg(fit: LogoFit, brandColor?: string | null): string {
  if (fit.bg) return fit.bg;
  if (fit.light) return brandColor && isDark(brandColor) ? brandColor : DARK;
  return "#ffffff";
}
