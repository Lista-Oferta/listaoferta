import type { APIRoute } from "astro";
import type { ProductDoc } from "@listaoferta/search";
import { LIMITS, SITE, appError, preflight, publicJson, storeLogo, toCoupon, toOfferLists } from "../../../lib/app-api";
import { getMenuCategories, type Coupon } from "../../../lib/catalog";
import { curateMenu } from "../../../lib/menu";
import {
  DESTAQUES_KEYS,
  PARTNER,
  PARTNER_KEYS,
  destaquesFrom,
  diversifyStores,
  homeCoupons,
  partnerFrom,
  readCache,
  type FeaturedStore,
  type HomeSection,
} from "../../../lib/home";
import { rateLimited } from "../../../lib/security";

/** Vitrines do app depois dos "Destaques do dia", na ordem da home do site. */
const APP_SECTIONS = [
  { key: "ate-500", fallback: "Até R$ 500" },
  { key: PARTNER.section, fallback: "Ofertas KaBuM!" },
  { key: "adidas", fallback: "Ofertas adidas" },
];

/**
 * GET /api/app/home — página inicial do app (formato Home de docs/api-app.md do app).
 * Tudo do home_cache numa consulta + categorias (cache por isolate) + 1 consulta das melhores ofertas.
 * Cache de borda de 10 min (o home_cache muda a cada 30 min ou mais).
 */
export const GET: APIRoute = async ({ request }) => {
  if (await rateLimited(request, "API_LIMITER")) return appError(request, "Muitas tentativas. Aguarde um minuto.", 429, true);
  try {
    const couponKey = `coupons:store:${PARTNER.slug}`;
    const keys = [
      ...new Set([
        "hero",
        "sections",
        "coupons:home",
        couponKey,
        "stores:featured",
        "stores:coupon-names",
        "section:com-cupom",
        ...DESTAQUES_KEYS,
        ...PARTNER_KEYS,
        ...APP_SECTIONS.map((s) => `section:${s.key}`),
      ]),
    ];
    const [m, categories] = await Promise.all([readCache(keys), getMenuCategories()]);
    const get = <T>(k: string) => ((m.get(k) as T[] | undefined) ?? []).filter(Boolean);

    const titles = new Map(get<HomeSection>("sections").map((s) => [s.key, s.title]));
    const sectionLists = APP_SECTIONS.map((s) =>
      (s.key === PARTNER.section ? partnerFrom(m) : get<ProductDoc>(`section:${s.key}`)).slice(0, LIMITS.section),
    );
    const [hero, destaques, withCoupon, ...sections] = await toOfferLists(
      [
        get<ProductDoc>("hero").slice(0, LIMITS.hero),
        destaquesFrom(m).slice(0, LIMITS.destaques),
        diversifyStores(get<ProductDoc>("section:com-cupom")).slice(0, LIMITS.withCoupon),
        ...sectionLists,
      ],
      get<string>("stores:coupon-names"),
    );

    const body = {
      hero,
      // mesma ordem e nomes do menu do site; path abre a categoria no app (/api/app/produtos?categoria=)
      categories: curateMenu(categories).slice(0, LIMITS.categories).map((c) => ({
        slug: c.slug,
        path: c.path,
        name: c.label,
        image: c.image_url ? new URL(c.image_url, SITE).href : `${SITE}/images/cat/${c.slug}.webp`,
      })),
      sections: [
        { key: "destaques", title: "Destaques do dia", offers: destaques },
        ...APP_SECTIONS.map((s, i) => ({ key: s.key, title: titles.get(s.key) ?? s.fallback, offers: sections[i] ?? [] })),
      ].filter((s) => s.offers.length),
      coupons: homeCoupons(get<Coupon>("coupons:home"), get<Coupon>(couponKey), LIMITS.coupons).map(toCoupon),
      withCoupon,
      stores: get<FeaturedStore>("stores:featured")
        .slice(0, LIMITS.stores)
        .map((s) => ({ slug: s.slug, name: s.name, logo: storeLogo(s.slug, s.logo_url), couponCount: s.coupons })),
    };
    return publicJson(request, body, 600);
  } catch (e) {
    console.error("[api/app/home]", e);
    return appError(request, "Não foi possível carregar agora.", 503, true);
  }
};

export const OPTIONS: APIRoute = ({ request }) => preflight(request);
