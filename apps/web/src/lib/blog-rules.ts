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

/**
 * Palavras que tiram produtos de um bloco do post (ex.: excluir="infantil,kids" num post para adultos).
 * Compara palavras inteiras, sem acento e sem diferença de maiúsculas.
 */
export function notExcluded(excluir?: string) {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // só letras, números e espaços nas palavras (nada de caracteres especiais de expressão regular)
  const words = (excluir ?? "").split(",").map((w) => norm(w).replace(/[^a-z0-9 ]/g, "").trim()).filter(Boolean);
  if (!words.length) return () => true;
  // aceita o plural ("crianca" tira "criancas")
  const re = new RegExp(`(^|[^a-z0-9])(${words.join("|")})s?([^a-z0-9]|$)`);
  return (p: { title: string }) => !re.test(norm(p.title));
}

/** Lojas parceiras com prioridade nos blocos do blog (aparecem primeiro). */
export const BLOG_PRIORITY_STORES = ["Samsung", "adidas", "Centauro", "Kabum", "Nike"];

const BRANDS = /\b(adidas|nike|puma|penalty|umbro|mizuno|joma|topper|olimpica|asics|fila|olympikus|under armour|new balance|kappa|diadora|lotto|jbl|samsung|apple|xiaomi|motorola|lg|philips|mondial|britania|electrolux|logitech|redragon|hyperx|razer|havit|multilaser|philco|arno|oster|walita)\b/;
const COLORS = /\b(preto|preta|branco|branca|azul|marinho|vermelho|vermelha|verde|amarelo|amarela|rosa|roxo|roxa|cinza|laranja|bege|marrom|dourado|prata|grafite|lilas|limao|off white)\b/g;

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Mesmo modelo em outro tamanho/cor = mesma chave ("Penalty Bravo Y-3.0 - 41 - MARINHO" → "penalty bravo y-3.0"). */
export function modelKey(title: string) {
  return plain(title.split(" - ")[0]!)
    .replace(COLORS, " ")
    .replace(/\b(tam(anho)?\.?\s*)?\d{2}(\/\d{2})?\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Variedade nos blocos de ofertas do blog: 1 produto por modelo, no máximo 2 por marca (completa com mais
 * só se faltar) e lojas parceiras primeiro (adidas, Centauro, KaBuM!), mantendo a ordem pedida dentro de cada grupo.
 */
export function diversify<T extends { title: string; stores?: string[] }>(items: T[], limit: number): T[] {
  const priority = (p: T) => (p.stores ?? []).some((s) => BLOG_PRIORITY_STORES.some((x) => plain(x) === plain(s)));
  const ordered = [...items.filter(priority), ...items.filter((p) => !priority(p))];
  const seen = new Set<string>();
  const unique = ordered.filter((p) => {
    const k = modelKey(p.title);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const perBrand = new Map<string, number>();
  const picked: T[] = [];
  const rest: T[] = [];
  for (const p of unique) {
    const brand = plain(p.title).match(BRANDS)?.[1] ?? `?${modelKey(p.title)}`;
    const n = perBrand.get(brand) ?? 0;
    if (n < 2) {
      perBrand.set(brand, n + 1);
      picked.push(p);
    } else rest.push(p);
  }
  return [...picked, ...rest].slice(0, limit);
}
