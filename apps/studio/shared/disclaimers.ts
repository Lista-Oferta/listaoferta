/**
 * Textos de defesa OBRIGATÓRIOS (regra comercial, não editável):
 * - toda divulgação de preço (De/Por, desconto, "por R$") leva o aviso de estoque;
 * - toda divulgação de cupom leva o aviso do lote de cupons.
 * Valem na arte (rodapé) e na legenda. Todo post tem preço, então o aviso de estoque sai sempre.
 */
import type { PostCopy } from "./types";

export const STOCK_NOTICE = "Oferta válida enquanto durarem os estoques.";
export const COUPON_NOTICE = "Sujeito a disponibilidade do lote de cupons.";

const COUPON_RE = /cupo[mn]/i;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** O post fala de cupom em algum lugar (campo cupom ou qualquer texto)? */
export function mentionsCoupon(c: Pick<PostCopy, "coupon" | "headline" | "subheadline" | "badge" | "bullets" | "caption" | "cta">) {
  return !!c.coupon || [c.headline, c.subheadline, c.badge, c.cta, c.caption, ...c.bullets].some((s) => COUPON_RE.test(s ?? ""));
}

/** Avisos que a arte e a legenda precisam mostrar. */
export function legalLines(c: PostCopy) {
  return mentionsCoupon(c) ? [STOCK_NOTICE, COUPON_NOTICE] : [STOCK_NOTICE];
}

/** Legenda com os avisos no final (tira cópias soltas para não repetir). */
export function withDisclaimers(caption: string, c: PostCopy) {
  const lines = legalLines({ ...c, caption });
  const keys = lines.map(norm);
  const body = caption
    .split("\n")
    .filter((l) => !keys.some((k) => norm(l).includes(k.replace(/\.$/, ""))) && !/^pre[cç]o sujeito a altera[cç][aã]o/i.test(norm(l).trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd();
  return `${body}\n\n${lines.join("\n")}`;
}

/** Aplica os avisos na legenda guardada. Use sempre que o texto do post for salvo. */
export const finalizeCopy = (c: PostCopy): PostCopy => ({ ...c, caption: withDisclaimers(c.caption, c) });
