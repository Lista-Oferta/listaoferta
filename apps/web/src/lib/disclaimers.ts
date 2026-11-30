/**
 * Textos de defesa OBRIGATÓRIOS (regra comercial):
 * - toda divulgação de preço (De/Por, desconto) leva STOCK_NOTICE;
 * - toda divulgação de cupom leva COUPON_NOTICE.
 * Os mesmos textos valem no Studio (apps/studio/shared/disclaimers.ts) e nos e-mails (apps/ingest/src/alerts.ts).
 */
export const STOCK_NOTICE = "Oferta válida enquanto durarem os estoques.";
export const COUPON_NOTICE = "Sujeito a disponibilidade do lote de cupons.";
