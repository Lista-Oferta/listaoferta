import type { APIRoute } from "astro";
import { appError, preflight, publicJson, toOfferLists } from "../../../lib/app-api";
import { getCategories } from "../../../lib/catalog";
import { getCouponStores } from "../../../lib/home";
import {
  DISCOUNT_STEPS,
  SORTS,
  attrLabel,
  categoryFilters,
  hasActiveFilters,
  parseSearchParams,
  priceIntent,
  priceRanges,
  searchProducts,
  type AttrFilter,
} from "../../../lib/search";
import { rateLimited } from "../../../lib/security";

/** Até quantas páginas (de 24) o app pode ir (o site vai até 200; no app, 50 já é muito). */
const MAX_PAGE = 50;
/** Opções por grupo de filtro (loja, marca...): as mais frequentes. */
const MAX_OPTIONS = 30;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const priceLabel = (r: { min?: number; max?: number }) =>
  r.min === undefined ? `Até ${brl(r.max!)}` : r.max === undefined ? `Acima de ${brl(r.min)}` : `${brl(r.min)} a ${brl(r.max)}`;

interface Option {
  value: string;
  count: number;
  selected: boolean;
}

function options(dist: Record<string, number>, selected: string[], order?: string[]): Option[] {
  const sel = new Set(selected);
  let entries = Object.entries(dist);
  if (order?.length) {
    const pos = new Map(order.map((v, i) => [v, i]));
    entries.sort((a, b) => (pos.get(a[0]) ?? 999) - (pos.get(b[0]) ?? 999));
  } else entries.sort((a, b) => b[1] - a[1]);
  const out = entries.slice(0, MAX_OPTIONS).map(([value, count]) => ({ value, count, selected: sel.has(value) }));
  for (const s of sel) if (!out.some((o) => o.value === s)) out.push({ value: s, count: dist[s] ?? 0, selected: true });
  return out;
}

/**
 * GET /api/app/produtos — a busca, as páginas de categoria e de loja do site, com filtros e paginação.
 * Mesmos parâmetros do site (lib/search.ts, parseSearchParams): q, pagina, ordem, categoria, loja,
 * preco_min, preco_max, desconto_min, com_cupom e os atributos (marca, cor, armazenamento...).
 * Devolve 24 produtos por página e os filtros possíveis (com contagem), como a lateral do site.
 * Cache de borda de 30 min (o app manda os parâmetros sempre na mesma ordem).
 */
export const GET: APIRoute = async ({ request, url }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  try {
    const params = parseSearchParams(url);
    params.q = params.q.replace(/\s+/g, " ").slice(0, 100);
    params.page = Math.min(params.page, MAX_PAGE);
    const cats = await getCategories();

    // Termo igual ao nome de uma categoria principal ("Celulares") → página da categoria.
    if (params.q && !params.facets.category.length) {
      const c = cats.find((x) => x.parent_id === null && (norm(x.name) === norm(params.q) || x.slug === norm(params.q)));
      if (c) {
        params.q = "";
        params.facets.category = [c.name];
      }
    }
    // Faixa de preço escrita no termo ("fone até 200 reais") → filtro de preço, como no site.
    if (params.q && params.minPrice === undefined && params.maxPrice === undefined) {
      const pi = priceIntent(params.q);
      if (pi && pi.q.length >= 2) Object.assign(params, { q: pi.q, minPrice: pi.min, maxPrice: pi.max });
    }
    if (!params.q && !hasActiveFilters(params)) return appError(request, "Digite o que você procura.", 400, true);

    const [result, couponStores] = await Promise.all([searchProducts(params), getCouponStores()]);
    if (!result) return appError(request, "A busca está indisponível agora. Tente de novo.", 503, true);
    const [items] = await toOfferLists([result.hits], couponStores);

    // Filtros (mesma ordem da lateral do site, SearchListing.astro)
    const catName = params.facets.category.length === 1 ? params.facets.category[0] : null;
    const categorySlug = catName ? (cats.find((c) => c.name === catName)?.slug ?? null) : null;
    let attrFilters: AttrFilter[] = categoryFilters(categorySlug);
    if (!attrFilters.length && result.attrDistribution.marca) attrFilters = [{ key: "marca", label: "Marca", sort: "count", values: [] }];
    const groups = [
      ...attrFilters.map((f) => ({
        key: f.key,
        label: attrLabel(f.key, categorySlug),
        options: options(result.attrDistribution[f.key] ?? {}, params.attrs[f.key] ?? [], f.sort === "options" ? f.values : undefined),
      })),
      { key: "loja", label: "Loja", options: options(result.facetDistribution.stores, params.facets.stores) },
      { key: "categoria", label: "Categoria", options: options(result.facetDistribution.category, params.facets.category) },
    ].filter((g) => g.options.length > 0);

    const body = {
      items: items ?? [],
      total: result.totalHits,
      page: params.page,
      totalPages: Math.min(result.totalPages, MAX_PAGE),
      q: params.q,
      corrected: result.corrected ?? null,
      sort: params.sort,
      sorts: Object.entries(SORTS).map(([key, s]) => ({ key, label: s.label })),
      filters: {
        groups,
        price: priceRanges(result.price).map((r) => ({
          min: r.min ?? null,
          max: r.max ?? null,
          label: priceLabel(r),
          selected: params.minPrice === r.min && params.maxPrice === r.max,
        })),
        priceSelected:
          params.minPrice !== undefined || params.maxPrice !== undefined
            ? { min: params.minPrice ?? null, max: params.maxPrice ?? null, label: priceLabel({ min: params.minPrice, max: params.maxPrice }) }
            : null,
        discount: DISCOUNT_STEPS.filter((d) => (result.discount[String(d)] ?? 0) > 0 || params.minDiscount === d).map((d) => ({
          value: d,
          label: `${d}% off ou mais`,
          count: result.discount[String(d)] ?? 0,
          selected: params.minDiscount === d,
        })),
        coupon: { count: result.couponCount, selected: params.withCoupon },
      },
    };
    return publicJson(request, body, 1800);
  } catch (e) {
    console.error("[api/app/produtos]", e);
    return appError(request, "A busca está indisponível agora. Tente de novo.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
