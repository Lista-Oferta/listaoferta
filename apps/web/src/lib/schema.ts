/**
 * Schema markup (JSON-LD) gerado automaticamente para todo o site.
 * Use com <script type="application/ld+json" set:html={toJsonLd(...)} /> (lib/jsonld.ts escapa o conteúdo).
 *
 * - siteGraph: Organization + WebSite (com busca) — em TODAS as páginas (Base.astro)
 * - breadcrumbLd: trilha de navegação
 * - productLd: Product + AggregateOffer com as ofertas de cada loja
 * - collectionLd: CollectionPage + ItemList (categorias, lojas, busca, blog)
 * - articleLd: BlogPosting
 */
import type { ProductDoc } from "@listaoferta/search";
import { SAME_AS } from "./social";

export const ORG_ID = (site: URL) => new URL("/#organizacao", site).href;
export const WEBSITE_ID = (site: URL) => new URL("/#site", site).href;

const abs = (path: string, site: URL) => new URL(path, site).href;
const clean = <T>(o: T): T => JSON.parse(JSON.stringify(o)); // remove undefined
const money = (n: number | null | undefined) => (n == null || Number.isNaN(Number(n)) ? undefined : Number(Number(n).toFixed(2)));

export function siteGraph(site: URL) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORG_ID(site),
        name: "ListaOferta",
        url: site.href,
        logo: { "@type": "ImageObject", url: abs("/brand/logo-1200.png", site), width: 1200, height: 400 },
        description: "Comparador de preços e cupons de desconto das principais lojas do Brasil.",
        areaServed: "BR",
        sameAs: SAME_AS,
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID(site),
        name: "ListaOferta",
        url: site.href,
        inLanguage: "pt-BR",
        publisher: { "@id": ORG_ID(site) },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${abs("/busca", site)}?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function breadcrumbLd(crumbs: { name: string; url: string }[], site: URL) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.url, site) })),
  };
}

const GTIN_KEY: Record<number, string> = { 8: "gtin8", 12: "gtin12", 13: "gtin13", 14: "gtin14" };

export interface ProductLdInput {
  slug: string;
  title: string;
  description?: string | null;
  image?: string | null;
  gtin?: string | null;
  brand?: string | null;
  category?: string | null;
  minPrice?: number | null;
  maxPrice?: number | null;
  /** atributos (cor, voltagem…) viram additionalProperty */
  attrs?: Record<string, unknown> | null;
  attrLabel?: (key: string) => string;
  offers: { price: number; store: string; url: string; inStock: boolean; listPrice?: number | null; shipping?: number | null }[];
}

export function productLd(p: ProductLdInput, site: URL) {
  const url = abs(`/produto/${p.slug}`, site);
  const inStock = p.offers.filter((o) => o.inStock);
  const prices = inStock.map((o) => Number(o.price)).filter((n) => n > 0);
  const gtin = p.gtin?.replace(/\D/g, "");
  const validUntil = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
  const props = Object.entries(p.attrs ?? {})
    .filter(([k, v]) => k !== "marca" && v != null && v !== "")
    .slice(0, 12)
    .map(([k, v]) => ({ "@type": "PropertyValue", name: p.attrLabel?.(k) ?? k, value: Array.isArray(v) ? v.join(", ") : String(v) }));

  return clean({
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#produto`,
    name: p.title,
    url,
    image: p.image?.startsWith("http") ? [p.image] : undefined,
    description: (p.description || `${p.title}: compare preços${inStock.length ? ` em ${inStock.length} oferta(s)` : ""} no ListaOferta.`).slice(0, 5000),
    sku: p.slug,
    ...(gtin && GTIN_KEY[gtin.length] ? { [GTIN_KEY[gtin.length]]: gtin } : {}),
    brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined,
    category: p.category ?? undefined,
    additionalProperty: props.length ? props : undefined,
    offers: prices.length
      ? {
          "@type": "AggregateOffer",
          priceCurrency: "BRL",
          lowPrice: money(Math.min(...prices)),
          highPrice: money(Math.max(...prices)),
          offerCount: inStock.length,
          availability: "https://schema.org/InStock",
          url,
          offers: inStock.slice(0, 20).map((o) => ({
            "@type": "Offer",
            price: money(o.price),
            priceCurrency: "BRL",
            priceValidUntil: validUntil,
            availability: "https://schema.org/InStock",
            itemCondition: "https://schema.org/NewCondition",
            url: abs(o.url, site),
            seller: { "@type": "Organization", name: o.store },
            shippingDetails:
              o.shipping === 0
                ? {
                    "@type": "OfferShippingDetails",
                    shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "BRL" },
                    shippingDestination: { "@type": "DefinedRegion", addressCountry: "BR" },
                  }
                : undefined,
          })),
        }
      : undefined,
  });
}

/** Página de coleção (categoria, loja, busca, blog) com a lista de itens da página. */
export function collectionLd(
  opts: { name: string; description?: string; url: string; items: { name: string; url: string; image?: string | null }[]; about?: object },
  site: URL,
) {
  const url = abs(opts.url, site);
  return clean({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": `${url}#pagina`,
    name: opts.name,
    description: opts.description || undefined,
    url,
    inLanguage: "pt-BR",
    isPartOf: { "@id": WEBSITE_ID(site) },
    about: opts.about,
    mainEntity: opts.items.length
      ? {
          "@type": "ItemList",
          numberOfItems: opts.items.length,
          itemListElement: opts.items.slice(0, 30).map((it, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: abs(it.url, site),
            name: it.name,
            image: it.image?.startsWith("http") ? it.image : undefined,
          })),
        }
      : undefined,
  });
}

/** Itens a partir dos produtos da busca (cards da página). */
export const productItems = (hits: ProductDoc[] | undefined) =>
  (hits ?? []).map((h) => ({ name: h.title, url: `/produto/${h.slug}`, image: h.imageUrl }));

export function articleLd(
  a: { title: string; description: string; url: string; image?: string; date: Date; updated?: Date; author: string; section?: string; tags?: string[]; wordCount?: number },
  site: URL,
) {
  const url = abs(a.url, site);
  return clean({
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${url}#artigo`,
    headline: a.title,
    description: a.description,
    url,
    mainEntityOfPage: url,
    image: a.image ? [abs(a.image, site)] : [abs("/brand/logo-1200.png", site)],
    datePublished: a.date.toISOString(),
    dateModified: (a.updated ?? a.date).toISOString(),
    author: { "@type": "Organization", name: a.author, url: site.href },
    publisher: { "@id": ORG_ID(site) },
    inLanguage: "pt-BR",
    articleSection: a.section,
    keywords: a.tags?.length ? a.tags.join(", ") : undefined,
    wordCount: a.wordCount,
    isPartOf: { "@id": WEBSITE_ID(site) },
  });
}

/** Perguntas frequentes do post (FAQPage). */
export function faqLd(faq: { q: string; a: string }[], url: string, site: URL) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "@id": `${abs(url, site)}#faq`,
    mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
