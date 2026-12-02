/**
 * REGRAS DOS PRODUTOS NO BLOG (valem para os posts manuais e os automáticos do Studio):
 *  - ativo e atualizado: pelo menos 1 oferta em estoque (offer_count > 0). A importação tira do estoque a
 *    oferta que a loja parou de mandar há 48 h (expire_stale_offers), o verificador de links tira link morto
 *    e a rotina de preços tira "sem estoque" na loja;
 *  - com foto REAL (https, sem "sem imagem"/placeholder/"ilustrativa"); foto quebrada é apagada pela
 *    rotina de preços (apps/ingest/scripts/refresh-prices.ts) e o produto some;
 *  - preço válido (> 0).
 * Produto que não passa some do post sozinho (os componentes trazem o próximo da busca).
 */
import type { ProductDoc } from "@listaoferta/search";

/** Foto genérica da loja/rede (não é a foto do produto). */
export const PLACEHOLDER_IMG = /noimage|no-image|no_image|sem[-_]?(foto|imagem)|placeholder|ilustrativ|indisponivel|default[-_.]|image-not-found|notfound/i;

export function blogProductOk(p: ProductDoc | null | undefined): p is ProductDoc {
  if (!p) return false;
  if (!(p.offerCount > 0) || !(Number(p.minPrice) > 0)) return false;
  return !!p.imageUrl && /^https:\/\//.test(p.imageUrl) && !PLACEHOLDER_IMG.test(p.imageUrl);
}
