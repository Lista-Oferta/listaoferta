/**
 * Textos de defesa OBRIGATÓRIOS (regra comercial):
 * - toda divulgação de preço (De/Por, desconto) leva STOCK_NOTICE;
 * - toda divulgação de cupom leva COUPON_NOTICE.
 * Os mesmos textos valem no Studio (apps/studio/shared/disclaimers.ts) e nos e-mails (apps/ingest/src/alerts.ts).
 */
export const STOCK_NOTICE = "Oferta válida enquanto durarem os estoques.";
/** Bebida alcoólica (Vinhos e Destilados): página da categoria e do produto. */
export const ALCOHOL_NOTICE = "Venda proibida para menores de 18 anos. Aprecie com moderação.";
export const ALCOHOL_ROOT = "vinhos-e-destilados";
export const COUPON_NOTICE = "Sujeito a disponibilidade do lote de cupons.";
