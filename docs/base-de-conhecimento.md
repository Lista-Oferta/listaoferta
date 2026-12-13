# Base de conhecimento: site + app

Fonte única para alinhar o **site** (`Lista-Oferta/listaoferta`, pasta `D:\Listaoferta`) e o **app**
(`listaoferta-app`, pasta `D:\listaoferta-app`). Mostra o que existe, onde está e o que dá para reaproveitar.
Atualizado em 13/12/2026. As regras de negócio completas ficam no `CLAUDE.md` do site; o contrato da API do app,
em `listaoferta-app/docs/api-app.md`.

> **Mudou algo estrutural** (tabela, rota, chave do `home_cache`, regra de negócio)? Atualize este arquivo no mesmo PR.

---

## 1. Visão geral

```
            Redes de afiliados (Lomadee, Awin, Rakuten) + Amazon (manual)
                                   │
        apps/ingest (Worker + Queues + crons)  ·  scripts no GitHub Actions
                                   │  grava
                                   ▼
                    Supabase (Postgres, plano Pro, máquina Micro)
             tabelas · RPCs · pg_cron monta o home_cache a cada 2–3 h
                                   │  lê (anon, 3 s de limite)
                                   ▼
        apps/web (Astro 7 SSR no Cloudflare Worker "listaoferta-web")
        páginas HTML · /go/ (saída afiliada) · /api/* · cache de borda
              │                     │                        │
         navegador            apps/studio (posts)      listaoferta-app (Expo)
                              via /api/feed/*          via /api/app/*        
```

| Peça | Tecnologia | Onde |
|---|---|---|
| Site | Astro 7 (SSR) + React 19 (ilhas) + Tailwind 4 | `apps/web` → Worker `listaoferta-web`, www.listaoferta.com.br |
| Importação | Cloudflare Worker + Queues (plano grátis) | `apps/ingest` (crons 06h/18h BRT + manutenção 03:30) |
| Rotinas pesadas | scripts TS no GitHub Actions (disparados pelo cron do Studio) | `apps/ingest/scripts`, `apps/studio/scripts`, `.github/workflows` |
| Banco | Supabase Postgres + pg_cron (Auth ainda sem uso) | `packages/db/supabase/migrations` (`supabase db push --remote`) |
| Redes de afiliados | adaptadores + preço ao vivo na loja | `packages/affiliates` |
| Studio (posts com IA) | Worker + Vite/React | `apps/studio` (só fala com o site por `/api/feed/*`) |
| App | Expo SDK 58, Expo Router | `listaoferta-app` (só fala com o site por `/api/app/*`) |

**Regra de ouro (vale para o app e para o Studio):** ninguém além do Worker do site acessa o banco. Clientes
(app, Studio, navegador) usam APIs do site, com cache de borda. Motivos: máquina Micro (Disk IO pouco), custo de
egress/log por chamada e chave do banco fora de qualquer cliente.

---

## 2. Rotas do site

### Páginas (o app pode abrir no navegador ou imitar)

| Rota | O que é |
|---|---|
| `/` | home (tudo do `home_cache` numa consulta: `getHomeExtras`) |
| `/{principal}` e `/{principal}/{sub}` | categoria (`[...path].astro`; nomes reservados em `packages/db/taxonomy/reserved.json`) |
| `/produto/{slug}` | produto: 1 consulta com ofertas, lojas e histórico de preço embutidos |
| `/busca?q=` | busca (`noindex`), filtros por query string |
| `/cupons`, `/loja/{slug}`, `/marcas`, `/ofertas-com-cupom` | cupons, página da loja/marca |
| `/blog`, `/blog/{slug}`, `/blog/natal` | blog (MDX + `blog_posts`), guia de presentes |
| `/links`, `/bio` | bio do Instagram/Facebook (rpc `bio_posts`) |
| `/privacidade`, `/exclusao-de-dados` | LGPD |
| `/partials/produto-cupons`, `/partials/produto-parecidos`, `/partials/destaques` | pedaços HTML carregados depois (fora do alcance dos robôs) |

### Saída para a loja (afiliado) — **o app usa sempre estas**

| Link | Destino |
|---|---|
| `/go/o/{offers.id}` | oferta (`offers.affiliate_url`) |
| `/go/c/{coupons.id}` | cupom (`coupons.affiliate_url`) |
| `/go/a/{ASIN}` | Amazon com a tag `listaofert059-20` (só ASIN cadastrado em `amazon_picks`) |

Só redireciona para URL gravada no banco (não é redirect aberto) e grava o clique em `clicks` (sem dado pessoal: país e
hash do user-agent). **Robôs e prévias de link não contam clique** (`lib/bots.ts`): o app deve abrir o `/go/` com o
navegador do sistema (`expo-web-browser`), nunca com WebView de user-agent próprio.

### APIs existentes

| Rota | Acesso | Para quê | Cache |
|---|---|---|---|
| `GET /api/suggest?q=` | público, `API_LIMITER` (60/min por IP) | autocomplete (rpc `search_suggest`) | `s-maxage=1800` |
| `POST /api/alerta` | só do próprio site (Origin) + `ALERT_LIMITER` | alerta de preço por e-mail (Resend) | — |
| `GET /api/feed/ofertas` | `FEED_TOKEN` | ofertas para posts (`fonte=destaques\|loja`, `lojas=`, `min_lojas=2`, `desconto_min`, `excluir`) | no-store |
| `GET /api/feed/produto/{slug}` | `FEED_TOKEN` | produto completo (`FeedProduct`: preço, loja, até 5 lojas, cupom, parcelas) | private 5 min |
| `GET /api/feed/parecidos/{slug}?n=2` | `FEED_TOKEN` | modelos parecidos (mesmo tipo e faixa de preço) | no-store |
| `GET /api/feed/cupons?limite=6` | `FEED_TOKEN` | melhores cupons, 1 por loja | no-store |
| `/api/feed/amazon` (GET/POST/PATCH/DELETE) | `FEED_TOKEN` | curadoria Amazon | — |
| `/api/feed/blog`, `/api/feed/blog/produtos`, `PATCH /api/feed/blog/{slug}` | `FEED_TOKEN` | blog automático | — |

`FEED_TOKEN` = header `Authorization: Bearer ...`, segredo compartilhado com o Studio (`lib/security.ts`,
`feedAuthorized`). **Não colocar esse token no app** (app é público): o app ganha rotas próprias em `/api/app/*`.

### API do app (`apps/web/src/pages/api/app/`, já no ar)

Contrato completo em `listaoferta-app/docs/api-app.md`. Funções comuns em `lib/app-api.ts` (`publicJson` com cache de
borda, `privateJson`, `appError`, `preflight`/CORS, `toOfferLists`, `toCoupon`, `storeLogo`, `LIMITS`).

| Rota | Reaproveita do site | Cache |
|---|---|---|
| `GET /api/app/home` | `home_cache` (`lib/home.ts`): topo, destaques, vitrines, cupons, ofertas com cupom, lojas | 10 min |
| `GET /api/app/menu` | `getMenuCategories` + `curateMenu` + `FEATURED_BRANDS` | 1 h |
| `GET /api/app/produtos?...` | `searchProducts` (busca, categoria e loja), 24 por página, filtros da lateral | 30 min |
| `GET /api/app/sugestoes?q=` | rpc `search_suggest` | 30 min |
| `GET /api/app/produto?slug=` | mesma consulta da página `/produto/[slug]` + cupons das lojas (como `/partials/produto-cupons`): uma linha por loja, cada uma com o seu `/go/o/{id}`; segue `product_redirects`/`product_gone` | 30 min |
| `GET /api/app/busca?q=` | antiga, trocada por `/produtos` | 30 min |
| `GET /api/app/cupons` | `getCoupons` + `dedupeCoupons` + `couponBadge`: **todos** os ativos, cada um com `storeSlug` (o app filtra por loja na tela; não cortar em 1 por loja) | 10 min |
| `GET /api/app/jogos/ofertas` | seções do `home_cache` | 1 h |
| `POST /api/app/auth/codigo`, `/entrar`, `/renovar`, `/sair` | Supabase Auth (código por e-mail), chave anon **só no Worker** | no-store |
| `GET/PATCH/DELETE /api/app/eu` | `auth.users` + `public.profiles` (migração `20261213120000_app_perfis.sql`) | no-store |

O `home_cache` não guarda o id da oferta: a API busca o `offers.id` da melhor oferta para montar o `/go/o/`
(`lib/app-api.ts`). Falta: `points_ledger` e `POST /api/app/pontos` (quando as regras de pontos forem decididas).

Todas: `rateLimited(request, "API_LIMITER")` (`lib/security.ts`), erro do banco → 503 (nunca 404), respostas
pequenas (só os campos do contrato), e **nada de consultas por item** (1 consulta por rota, de preferência no
`home_cache`). Adicionar `app` em `packages/db/taxonomy/reserved.json`? Não precisa: `/api/` já não é categoria.

---

## 3. Banco de dados (Supabase)

### Tabelas principais

| Tabela | Conteúdo | Colunas que o app usa |
|---|---|---|
| `products` | 1 linha por modelo | `id`, `slug`, `title`, `image_url`, `min_price`, `max_price`, `offer_count`, `discount_pct`, `has_coupon`, `attrs`, `category_id`, `root_category_id`, `brand_id` |
| `offers` | oferta de uma loja para um produto (1 por modelo por loja) | `id` (vai no `/go/o/`), `product_id`, `store_id`, `price`, `list_price` ("De"), `installments`, `shipping_price`, `in_stock`, `variants` (cores/tamanhos) |
| `price_history` | preço por oferta ao longo do tempo | `offer_id`, `price`, `captured_at` (embutir: `offers(price_history(...))`) |
| `stores` | lojas | `slug`, `name`, `logo_url`, `brand_color`, `is_active`, `has_products`, `max_products` (0 = pausada/só cupom) |
| `categories` | árvore de categorias | `slug`, `path` (URL), `name`, `parent_id`, `image_url`, `sort_order`, `blocked` |
| `brands` | marcas | `slug`, `name` |
| `coupons` | cupons | `id` (vai no `/go/c/`), `store_id`, `code` (null = sem código), `title`, `discount_type` (`percent`/`fixed`/`free_shipping`/`other`), `discount_value`, `min_purchase`, `expires_at`, `is_active`, `score` |
| `home_cache` | JSON pronto montado pelo pg_cron (`key`, `data`, `updated_at`) | ver abaixo |
| `home_sections` | definição das vitrines (`hit_terms`, `pin_terms`, `exclude_terms`, `stores`, `in_chips`) | — (o app lê o resultado no `home_cache`) |
| `home_hero`, `home_ai_picks` | topo e curadoria da IA | via `home_cache` |
| `amazon_picks` | destaques Amazon (sem preço) | `asin`, `title`, `image`, `active` |
| `gift_guide_ideas` | ideias do guia de presentes | via `home_cache` `guide:natal` |
| `blog_posts` | posts do blog automático | — |
| `price_alerts` | alertas de preço por e-mail | — (dado pessoal; só service_role) |
| `clicks` | cliques no `/go/` | — |
| `studio_posts`, `studio_brands` | Studio | — |
| `search_log`, `search_synonyms`, `search_phrases`, `search_stopwords`, `search_words` | busca | — |
| `product_gone`, `product_redirects`, `offer_blocks`, `reclass_queue` | manutenção do catálogo | — |

Tabelas do app: `profiles` (já existe); `points_ledger` a criar (SQL em `listaoferta-app/docs/api-app.md`).
**Embed de categorias:** `products` tem duas FKs para `categories`; use `categories!category_id(...)`.
Os tipos em `packages/db/src/database.types.ts` estão desatualizados: confira nas migrações.

### Chaves do `home_cache` (o jeito barato de ler)

| Chave | O que tem |
|---|---|
| `hero` | "Ofertas do momento" (3 vagas) |
| `section:destaques-ia` | "Destaques do dia" da curadoria IA (usado quando tem 8+) |
| `section:persona-ela-30`, `-gamer`, `-ela-50`, `-ele-30-50` | reserva dos destaques (3 por persona) |
| `section:ate-500`, `section:tecnologia`, `section:kabum-ate-500`, `section:adidas`, `section:livros`, `section:vinhos-presente` | vitrines da home |
| `section:marca-{slug}` | vitrine por marca (ex.: `marca-samsung`, `marca-oppo`) |
| `section:com-cupom` | "Ofertas com cupom" (até 160) |
| `section:natal-*` | abas da faixa de Natal (até 25/12) |
| `coupons:home`, `coupons:store:{slug}` | cupons da home e por loja |
| `stores:featured`, `stores:coupon-names` | lojas em destaque / com cupom |
| `guide:natal` | guia de presentes |

Cada `section:*` é uma lista de `ProductDoc` (abaixo). Ler várias chaves numa consulta: `readCache([...])`.

### Funções (RPC) liberadas para anon

`search_products` (busca com filtros: `p_q`, `p_brands`, `p_stores`, `p_categories`, `p_min_price`, `p_max_price`,
`p_sort`, `p_page`, `p_page_size`, `p_attrs`, `p_min_discount`, `p_with_coupon`), `search_suggest` / `suggest_products`
(autocomplete), `correct_query` (corrige digitação), `featured_products`, `category_counts`, `bio_posts`,
`bio_post_coupons`, `sitemap_products`, `sitemap_product_count`. O resto é só service_role.

### Rotinas (pg_cron) que mantêm tudo vivo

`refresh_home_cache` / `refresh_home_curation` / `refresh_home_hero` / `refresh_home_ai` (a cada 2 h),
`refresh_has_coupon` + `refresh_coupon_section`, `refresh_gift_guide` (3 h), `refresh_search_trending`,
`catalog_cleanup` + `catalog_rules` (6 h), `product_gone_match` (5 min, lotes de 400), `reclassify_batch` (3 min),
`lgpd_cleanup` (diário). Preços ao vivo das ofertas em destaque: `refresh-prices.ts` (GitHub Actions, 3 h).
**O app não precisa de rotina própria**: lê o que já é atualizado.

---

## 4. Modelos de dados prontos para reaproveitar

```ts
// packages/search/src/index.ts — item de lista (vitrines, busca, home_cache)
interface ProductDoc {
  id: string; slug: string; title: string; brand?: string; category?: string;
  categoryPath?: string[]; stores: string[]; minPrice: number | null; maxPrice: number | null;
  offerCount: number; discountPct?: number; imageUrl?: string;
  attributes?: Record<string, string | number | boolean>; updatedAt: number;
}

// apps/web/src/lib/feed.ts — produto completo (o mais próximo do que o app precisa na tela de produto)
interface FeedProduct {
  slug; url; title; brand; category; image; price; listPrice; discountPct;
  store: { name; slug; logo; color }; storeCount; installments: string | null; freeShipping: boolean;
  coupon: { code; title } | null; attrs; storeUrl; rootCategory;
  offers: { store; price }[];   // até 5 lojas, do mais barato ao mais caro
}

// apps/web/src/lib/catalog.ts
interface Coupon { id; code; title; description; discount_type; discount_value; expires_at; stores: { name; slug; logo_url; website_url } }
interface Category { id; parent_id; slug; path; name; image_url; description; sort_order; products }
```

**Mapeamento para o app** (`listaoferta-app/src/api/types.ts`): `ProductDoc`/`FeedProduct` → `Offer`
(`minPrice`→`price`, `listPrice`→`oldPrice`, `storeCount`, `goUrl` = `/go/o/{id da melhor oferta}`);
`Coupon` → `Coupon` (`badge` = `couponBadge()`, `goUrl` = `/go/c/{id}`).
Atenção: `ProductDoc.id` é o id do **produto**; o `/go/o/` precisa do id da **oferta**. A API do app já resolve isso
(`toOfferLists` em `lib/app-api.ts` busca o `offers.id` da melhor oferta).

---

## 5. O que reaproveitar (código e regras)

| Item | No site | No app |
|---|---|---|
| Textos de defesa | `apps/web/src/lib/disclaimers.ts` (+ `apps/studio/shared/disclaimers.ts`) | `src/lib/disclaimers.ts` — **texto idêntico** |
| Selo do cupom | `couponBadge` (`lib/catalog.ts`) | vem pronto da API em `badge` |
| Não repetir cupom | `dedupeCoupons` (`lib/catalog.ts`); 1 por loja na home; KaBuM até 2 (`homeCoupons`) | feito na API |
| Máx. 2 produtos por loja nas listas | `diversifyStores` (`lib/home.ts`) | feito na API |
| Formatar R$ | `formatPrice` (`lib/format.ts`) | `formatBRL` (`src/lib/format.ts`), mesmo resultado |
| Desconto e selos do card | `ProductCard.astro` ("-N%" a partir de 5%, "Loja oficial" = `OFFICIAL_STORES` em `lib/menu.ts`, "+ cupom") | `offer-card.tsx` (mesma regra) |
| Marcas em destaque | `FEATURED_BRANDS` (`lib/menu.ts`, de `packages/db/taxonomy/lojas-foco.json`; **Samsung em 1º**) | vir pela API (`stores`) |
| Lojas pausadas | `paused: true` em `lib/menu.ts` + `stores.is_active=false` | a API já filtra |
| Logos das lojas | `public/logos/{slug}.webp` + `logoFit`/`logoCardBg` (`lib/logos.ts`, manifesto com cor de fundo) | usar a URL do site; regra do fundo: fundo próprio do logo → mesma cor; logo branco → cor da marca |
| Fotos de categoria | `public/images/cat/{slug}.webp` (600x400) | URL do site |
| Cores e fontes | `apps/web/src/styles/global.css` (`@theme`): `#03183A`, `#F7A401`, `#F5F7FB`; Sora + Manrope | `src/constants/theme.ts` |
| Logo e ícone | `apps/web/public/brand/`, `public/icon-*.png` | `assets/images/` |
| Busca: intenção de preço | `priceIntent` ("até 50 reais", "entre X e Y") | a API aplica |
| Busca: sinônimos, plural, acessório perde | no banco (`search_phrases`, `search_synonyms`, `singular_forms`, `search_title_bonus`) | grátis via `search_products` |
| Sazonal (Natal até 25/12) | `isChristmasSeason`, `XMAS_TABS` (`lib/seasonal.ts`), `guide:natal` | a API pode mandar uma seção extra |
| Amazon | `amazonUrl`, `amazonImage`, `AMAZON_TAG` (`lib/amazon.ts`) | só via `/go/a/{ASIN}`; **nunca preço da Amazon** (contrato) |
| Bebida alcoólica | `ALCOHOL_NOTICE` + aviso 18+ | `src/lib/disclaimers.ts` |
| Comida/remédio fora de posts | `allowedForPost` (`lib/feed.ts`) | vale para jogos/prêmios do app também (sugestão) |
| Eventos de análise | `loTrack`, `data-ga-*` (`components/Analytics.astro`, `lib/ga.ts`) | mesmos nomes de evento (`view_item`, `search`, `ir_para_loja`, `revelar_cupom`) se o app tiver GA4/Firebase |
| Redes sociais | `lib/social.ts` | links do perfil |

---

## 6. Regras de negócio que valem para os dois

- **pt-BR** em tudo; R$ 1.234,56; datas dd/mm/aaaa.
- **Preço** (De/Por, desconto) leva "Oferta válida enquanto durarem os estoques."; **cupom** leva "Sujeito a disponibilidade do lote de cupons.".
- **Toda saída para loja pelo `/go/`** (afiliado + contagem de clique).
- **Código do cupom só depois do "Revelar cupom"** e nunca em posts/artes.
- **Samsung tem prioridade total** em listas de marcas; lojas foco em `packages/db/taxonomy/lojas-foco.json`.
- **Catálogo sem**: alimentos e bebidas (exceto Vinhos e Destilados, com aviso 18+), remédio com receita, peças, serviços, garantia estendida, produto sem foto, abaixo de R$ 20.
- **LGPD**: nenhum dado pessoal em eventos; política em `/privacidade` (atualizar quando o app guardar e-mail/conta); oferecer apagar a conta.
- **Amazon**: sem preço e sem robô lendo o site da Amazon.
- **Pontos/prêmios do app**: conferir regras das redes de afiliados (tráfego incentivado) antes de dar prêmio por clique/compra (`listaoferta-app/docs/pontos.md`).

---

## 7. Limites e custos (pensar antes de criar qualquer coisa)

| Recurso | Limite | Consequência para o app |
|---|---|---|
| Supabase Pro, máquina **Micro** (1 GB RAM, Disk IO limitado) | carga é o gargalo | toda rota do app lê `home_cache` ou 1 consulta; cache de borda sempre |
| papel anon | 3 s por consulta | consultas pesadas → `home_cache` |
| egress 250 GB / logs | cada chamada gera log | nada de consulta por item; respostas enxutas |
| Cloudflare `API_LIMITER` | 60 req/min por IP | o app não deve fazer polling |
| GitHub Actions | 2.000 min/mês (repositório privado, orçamento US$ 0) | CI do app também consome; PRs pequenos |
| Deploy do site | troca a chave do cache de borda | não fazer deploy no meio de job pesado |

---

## 8. Ambientes, segredos e comandos

| Onde | Segredos/variáveis |
|---|---|
| Worker do site | `SUPABASE_URL` (var), `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `ALERT_FROM`, `FEED_TOKEN` (`wrangler secret put`, via Bash com `printf '%s'`) |
| Studio | `FEED_TOKEN`, chaves da IA e da Meta, `GITHUB_DISPATCH_TOKEN` |
| App | só `EXPO_PUBLIC_API_URL` e `EXPO_PUBLIC_USE_MOCK` (tudo que é `EXPO_PUBLIC_*` fica visível no app: **nunca segredo**) |

| Tarefa | Comando |
|---|---|
| Rodar o site | `pnpm --filter @listaoferta/web dev` |
| Migração do banco | `supabase db push --remote` (nunca a stack local) |
| Depois de deploy do site | `node apps/web/scripts/smoke.mjs` |
| Rodar o app | `cd listaoferta-app && npm start` (`w` = navegador, QR = Expo Go) |
| Checar o app | `npm run check` |

---

## 9. Mapa de arquivos do site (para achar rápido)

```
apps/web/src/
  pages/            rotas (ver seção 2); api/ = APIs; go/ = saída afiliada; partials/ = pedaços HTML
  lib/
    db.ts           publicDb() (anon) e serviceDb() (service_role)
    home.ts         home_cache, vitrines, personas, cupons da home, guia de presentes
    catalog.ts      categorias, cupons, couponBadge, dedupeCoupons, lojas em destaque
    search.ts       busca (parse de filtros, intenção de preço, search_products, suggest)
    feed.ts         dados para o Studio (FeedProduct, destaques, descontos, parecidos, cupons)
    security.ts     rateLimited, feedAuthorized
    bots.ts         lista de robôs (não contam clique; IA bloqueada)
    menu.ts         FEATURED_BRANDS, OFFICIAL_STORES, ordem do menu
    logos.ts        encaixe e cor de fundo dos logos
    disclaimers.ts  textos de defesa
    format.ts       formatPrice
    seo.ts, schema.ts, jsonld.ts, category-seo.ts   SEO
    amazon.ts, seasonal.ts, gift-guide.ts, blog*.ts, email.ts, ga.ts, social.ts
  components/       ProductCard, CouponCard, CouponModal, SearchBox (React), CategoryStrip, BrandStrip...
  styles/global.css cores e fontes (@theme)
packages/
  db/supabase/migrations/   todas as tabelas e funções (180+ migrações, em ordem de data)
  db/taxonomy/              lojas-foco.json, reserved.json, regras de categorias
  affiliates/src/           awin, lomadee, rakuten, live-price (preço ao vivo na loja), variants
  search/src/               ProductDoc
apps/ingest/                Worker de importação + scripts (preços, links, fotos, Awin)
apps/studio/                posts com IA (ver apps/studio/README.md)
docs/                       roadmap, deploy, blog, ads-meta, este arquivo
```
