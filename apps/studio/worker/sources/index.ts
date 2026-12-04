/**
 * Fontes de produtos. Hoje: ListaOferta (pela API pública de feed do site).
 * No SaaS: adicionar outras (link de qualquer loja, planilha, catálogo próprio) implementando ProductSource.
 */
import type { Brand, PostCoupon, SourceProduct } from "../../shared/types";

export interface SuggestOpts {
  minDiscount: number;
  minPrice: number;
  exclude: string[];
  limit: number;
  /** destaques = vitrines da home; loja = maiores descontos das lojas em `stores`; vazio = maiores descontos do site */
  source?: "destaques" | "loja";
  /** slugs das lojas aceitas / recusadas (loja do melhor preço) */
  stores?: string[];
  skipStores?: string[];
  /** mínimo de lojas vendendo, com diferença de preço (post "comparar lojas") */
  minStores?: number;
}

export interface ProductSource {
  /** Produto a partir de um link ou identificador colado pelo usuário. */
  fromLink(link: string): Promise<SourceProduct | null>;
  /** Sugestões para o modo automático (bom desconto, com foto), sem repetir os já usados. */
  suggest(opts: SuggestOpts): Promise<SourceProduct[]>;
  /** Modelos parecidos (mesmo tipo e faixa de preço, outras marcas), para "comparar modelos". */
  similar(slug: string, n: number): Promise<SourceProduct[]>;
  /** Cupons ativos (1 por loja), para "cupons da semana". */
  coupons(limit: number): Promise<PostCoupon[]>;
}

export function listaOferta(baseUrl: string, token?: string): ProductSource {
  const base = baseUrl.replace(/\/$/, "");
  const get = async <T>(path: string) => {
    const res = await fetch(base + path, { headers: { Accept: "application/json", "User-Agent": "listaoferta-studio", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`fonte ${res.status}`);
    return (await res.json()) as T;
  };
  return {
    async fromLink(link) {
      const m = link.trim().match(/\/produto\/([a-z0-9-]+)/i) ?? link.trim().match(/^([a-z0-9-]{3,200})$/i);
      if (!m) return null;
      return get<SourceProduct>(`/api/feed/produto/${encodeURIComponent(m[1]!.toLowerCase())}`);
    },
    async similar(slug, n) {
      const r = await get<{ items: SourceProduct[] }>(`/api/feed/parecidos/${encodeURIComponent(slug)}?n=${n}`);
      return r?.items ?? [];
    },
    async coupons(limit) {
      const r = await get<{ items: PostCoupon[] }>(`/api/feed/cupons?limite=${limit}`);
      return r?.items ?? [];
    },
    async suggest({ minDiscount, minPrice, exclude, limit, source, stores, skipStores, minStores }) {
      const qs = new URLSearchParams({ desconto_min: String(minDiscount), preco_min: String(minPrice), limite: String(limit), excluir: exclude.slice(0, 200).join(",") });
      // destaques = vitrines da home (campeões de venda, KaBuM, adidas); a fonte já tira comida e medicamento
      if (source) qs.set("fonte", source);
      if (stores?.length) qs.set("lojas", stores.join(","));
      if (skipStores?.length) qs.set("sem_lojas", skipStores.join(","));
      if (minStores && minStores > 1) qs.set("min_lojas", String(minStores));
      const r = await get<{ items: SourceProduct[] }>(`/api/feed/ofertas?${qs}`);
      return r?.items ?? [];
    },
  };
}

/** token = FEED_TOKEN (o feed do site exige). */
export function sourceFor(brand: Brand, token?: string): ProductSource {
  switch (brand.source?.type) {
    case "listaoferta":
    default:
      return listaOferta(brand.source?.baseUrl ?? "https://www.listaoferta.com.br", token);
  }
}
