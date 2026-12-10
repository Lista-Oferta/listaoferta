import type { NormalizedCoupon } from "./index";

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Normaliza EAN/GTIN: só dígitos, tamanhos válidos (8, 12, 13, 14),
 * dígito verificador correto, e completa com zeros à esquerda até 14 (GTIN-14),
 * para que o mesmo produto case entre lojas mesmo com formatos diferentes.
 */
export function normalizeGtin(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const digits = value.replace(/\D/g, "");
  if (![8, 12, 13, 14].includes(digits.length)) return undefined;
  if (/^0+$/.test(digits)) return undefined;
  const gtin = digits.padStart(14, "0");
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(gtin[i]) * (i % 2 === 0 ? 3 : 1);
  const check = (10 - (sum % 10)) % 10;
  return check === Number(gtin[13]) ? gtin : undefined;
}

/** Extrai o tipo de desconto do texto do cupom ("10% OFF", "R$ 50 de desconto", "frete grátis"). */
export function parseDiscount(text: string): Pick<NormalizedCoupon, "discountType" | "discountValue"> {
  const pct = text.match(/(\d{1,2})\s*%/);
  if (pct) return { discountType: "percent", discountValue: Number(pct[1]) };
  // "R$ X" que não seja a compra mínima ("acima de R$ 299,90")
  const brl = [...text.matchAll(/(acima de\s*|a partir de\s*|m[ií]nim[oa] de\s*)?R\$\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?/gi)].find((m) => !m[1]);
  if (brl) return { discountType: "fixed", discountValue: Number(`${brl[2]!.replace(/\./g, "")}.${brl[3] ?? "00"}`) };
  if (/frete\s+gr[aá]tis/i.test(text)) return { discountType: "free_shipping" };
  return { discountType: "other" };
}

/** Decodifica entidades HTML que algumas lojas mandam no título ("Capad&#xF3;cia" → "Capadócia"). */
export function decodeEntities(text: string): string {
  if (!text || !text.includes("&")) return text;
  // feeds com entidade dupla ("&amp;#xe9;"): decodifica até estabilizar (no máximo 3 vezes)
  let out = text;
  for (let i = 0; i < 3; i++) {
    const next = decodeOnce(out);
    if (next === out) break;
    out = next;
  }
  return out;
}

function decodeOnce(text: string): string {
  return text
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#([0-9]{1,7});/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
