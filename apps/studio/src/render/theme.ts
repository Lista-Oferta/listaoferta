/** Tokens visuais de cada estilo, calculados a partir das cores da marca. */
import type { Colors, StyleKey } from "../../shared/types";

const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
};
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
export const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
};
export const alpha = (hex: string, a: number) => {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};
export const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** texto legível sobre uma cor */
export const onColor = (hex: string) => (luminance(hex) > 0.4 ? "#0b1220" : "#ffffff");

export interface Theme {
  dark: boolean;
  bg: string;
  bgImage?: string;
  text: string;
  muted: string;
  card: string;
  accent: string;
  onAccent: string;
  priceColor: string;
  heading: string; // família da fonte dos títulos
  body: string;
  headingWeight: number;
  frame?: string;
  cardBorder?: string;
  radius: number;
}

export function theme(style: StyleKey, c: Colors): Theme {
  switch (style) {
    case "tecnologico": {
      const base = luminance(c.primary) < 0.08 ? mix(c.primary, "#000000", 0.35) : mix(c.primary, "#020617", 0.75);
      return {
        dark: true,
        bg: base,
        bgImage: `radial-gradient(circle at 85% 8%, ${alpha(c.accent, 0.38)} 0%, ${alpha(c.accent, 0)} 42%), radial-gradient(circle at 0% 100%, ${alpha(mix(c.primary, "#3b82f6", 0.5), 0.45)} 0%, ${alpha(c.primary, 0)} 50%)`,
        text: "#ffffff",
        muted: "rgba(255,255,255,0.72)",
        card: "#ffffff",
        accent: c.accent,
        onAccent: onColor(c.accent),
        priceColor: c.accent,
        heading: "Sora",
        body: "Manrope",
        headingWeight: 800,
        radius: 44,
      };
    }
    case "moderno": {
      const dark = luminance(c.primary) < 0.4;
      return {
        dark,
        bg: c.primary,
        bgImage: `linear-gradient(160deg, ${alpha("#ffffff", 0.0)} 55%, ${alpha(c.accent, 0.35)} 100%)`,
        text: onColor(c.primary),
        muted: dark ? "rgba(255,255,255,0.78)" : "rgba(11,18,32,0.7)",
        card: "#ffffff",
        accent: c.accent,
        onAccent: onColor(c.accent),
        priceColor: dark ? "#ffffff" : "#0b1220",
        heading: "Sora",
        body: "Manrope",
        headingWeight: 800,
        radius: 28,
      };
    }
    case "classico":
      return {
        dark: false,
        bg: "#f6f1e7",
        text: "#1c1a17",
        muted: "rgba(28,26,23,0.68)",
        card: "#ffffff",
        accent: c.primary,
        onAccent: onColor(c.primary),
        priceColor: c.primary,
        heading: "Playfair Display",
        body: "Manrope",
        headingWeight: 700,
        frame: alpha(c.primary, 0.55),
        radius: 8,
      };
    case "minimalista":
    default:
      return {
        dark: false,
        bg: "#ffffff",
        text: "#0b1220",
        muted: "rgba(11,18,32,0.6)",
        card: "#ffffff",
        cardBorder: "#e5e7eb",
        accent: c.accent,
        onAccent: onColor(c.accent),
        priceColor: "#0b1220",
        heading: "Manrope",
        body: "Manrope",
        headingWeight: 700,
        radius: 32,
      };
  }
}
