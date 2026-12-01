/**
 * GA4: item no formato de comércio (relatórios de produtos do GA4).
 * O envio é feito pelo script central em components/Analytics.astro, a partir de atributos no HTML:
 *   data-ga-item='{...}'    no link de um produto (cartão, arte da bio, botão da loja)
 *   data-ga-list="Nome"     no contêiner de uma lista de produtos (gera view_item_list e select_item)
 *   data-ga-store / data-ga-price   nos links /go/ (evento ir_para_loja)
 *   <GaEvent name params /> evento da página (view_item, search)
 */
export interface GaItem {
  item_id: string;
  item_name: string;
  item_brand?: string;
  item_category?: string;
  item_category2?: string;
  affiliation?: string;
  price?: number;
  discount?: number;
}

const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as T;
const num = (v: unknown) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? undefined : Math.round(Number(v) * 100) / 100);

export function gaItem(p: {
  slug: string;
  title: string;
  brand?: string | null;
  category?: string | null;
  category2?: string | null;
  price?: number | string | null;
  listPrice?: number | string | null;
  store?: string | null;
}): GaItem {
  const price = num(p.price);
  const list = num(p.listPrice);
  return clean({
    item_id: p.slug,
    item_name: p.title.slice(0, 100),
    item_brand: p.brand ?? undefined,
    item_category: p.category ?? undefined,
    item_category2: p.category2 ?? undefined,
    affiliation: p.store ?? undefined,
    price,
    discount: price !== undefined && list !== undefined && list > price ? Math.round((list - price) * 100) / 100 : undefined,
  });
}

/** Item a partir de um produto das grades (ProductDoc). */
export const gaItemFromDoc = (p: { slug: string; title: string; brand?: string; category?: string; minPrice: number | null; stores?: string[] }) =>
  gaItem({ slug: p.slug, title: p.title, brand: p.brand, category: p.category, price: p.minPrice, store: p.stores?.length === 1 ? p.stores[0] : undefined });
