# ListaOferta

Comparador de preços e cupons (Brasil). Monorepo pnpm + Turborepo:
- `apps/web`: Astro 7 (SSR) no Cloudflare Workers (`listaoferta-web`), domínio www.listaoferta.com.br
- `apps/ingest`: Worker de importação de afiliados (Lomadee) com Queues e crons, plano gratuito
- `packages/db`: migrações Supabase (`supabase db push --remote`; nunca usar a stack local)
- `packages/affiliates`: adaptadores de redes de afiliados
- `apps/studio`: criador de posts com IA (`listaoferta-studio`), isolado para virar SaaS. Fala com o site só pela API `/api/feed/*`; ver [apps/studio/README.md](apps/studio/README.md)

## Idioma: português do Brasil (pt-BR)
O site é brasileiro. Tudo em **pt-BR**: textos do site, nomes de categorias, SEO, mensagens, docs, commits e a conversa com o usuário. Poucos passos de cada vez.
Evite termos de Portugal:
- freio (não travão), celular (não telemóvel), tela (não ecrã), usuário (não utilizador)
- compartilhar (não partilhar), cadastro (não registo), contato (não contacto), arquivo (não ficheiro)
- banheiro (não casa de banho), geladeira (não frigorífico), ônibus (não autocarro)
- moletom ou blusa (não camisola), tênis (não sapatilhas desportivas), esporte (não desporto)
- time (não equipa), goleiro (não guarda-redes), café da manhã (não pequeno-almoço)
- "talvez" (não "se calhar"), "baixar" (não "transferir" um arquivo)
Valores em R$ (1.234,56), datas dd/mm/aaaa, lang="pt-BR".

## URLs
Categorias ficam na raiz: /{principal}/{sub}. Nomes reservados (páginas do sistema) em packages/db/taxonomy/reserved.json; ao criar uma página nova, adicione o nome lá.

## Blog
Posts em `apps/web/src/content/blog/*.mdx` (como publicar: [docs/blog.md](docs/blog.md)). **Regra:** todo conteúdo de produtos sugere a versão mais barata e a mais cara/completa (`<BaratoECompleto>`). Confira se a busca automática não pegou acessório ou item fora do tema.

## Textos de defesa (obrigatórios)
Toda divulgação de preço (De/Por, desconto) leva "Oferta válida enquanto durarem os estoques." e toda divulgação de cupom leva "Sujeito a disponibilidade do lote de cupons.". Vale para o site, blog, e-mails e Studio (arte e legenda). Use as constantes de `apps/web/src/lib/disclaimers.ts` e `apps/studio/shared/disclaimers.ts`.

## Regras da home e vitrines
- **Personas → "Destaques do dia" (1ª vitrine):** 3 produtos por persona, intercalados (`PERSONAS` em `lib/home.ts`; vitrines ocultas `persona-*` em `home_sections` com `hit_terms`): ela 30 (cabelo, beleza, tênis de marca), gamer 23–40 (jogos, console, periféricos), ela 50+ (livros, roupas, eletro), ele 30–50 (eletro, carro, ferramentas, tênis de marca). Também alimentam o automático do Studio.
- **Ofertas em destaque (antes das personas):** "Até R$ 500" (mix de livros, Funko, tênis, fones, air fryer, perfumes); a 2ª é "Ofertas KaBuM!" (key `tecnologia`, só KaBuM, botão laranja especial, só produtos de interesse amplo: notebooks, celulares, fones, consoles, TVs, eletro; `exclude_terms` tira acessórios). Sem faixa/seção própria da KaBuM fora daí.
- **Vitrines em mix:** intercalam categorias. **"Até R$ 500" = só campeões de venda** (`home_sections.hit_terms`, 1 por tipo; dentro do tipo vence o vendido em mais lojas) **+ fixados** (`pin_terms`: perfume do Cebolinha, fone TWS AIWA, air fryer Nutribullet, GTA 5). Funko só Star Wars, tênis só Nike/Adidas; fora garrafa térmica, mochila, óculos, rasteira. "Ofertas KaBuM!" **foco sempre no universo gamer de periféricos**: 8 itens até R$ 500 (vitrine oculta `kabum-ate-500`: headset, mouse, teclado, kit, controle, mousepad, microfone gamer) + 8 acima de R$ 500 (`tecnologia`: notebook/monitor/cadeira gamer, periféricos premium, console, volante); `hit_terms` em ordem de prioridade, do mais barato ao mais caro; GTA 5 fixado quando voltar ao feed.
- **Bio do Instagram/Facebook:** `/links` (página de links + últimas artes, cada uma direto no produto) e `/bio` (todas as artes publicadas). Dados: rpc `bio_posts`. No Facebook o post leva o link do produto no texto.
- **Redes sociais:** `lib/social.ts` (rodapé e schema.org `sameAs`): Instagram @listaofertas, página e grupo no Facebook.
- **Posts automáticos do Studio:** dos destaques da home, nunca comida/medicamento (`allowedForPost` em `lib/feed.ts`), e só com a oferta viva no site e na loja (checada ao criar e antes de publicar). **Variedade de lojas** (`autoStorePlan` em `apps/studio/worker/index.ts`): o 1º post do dia é da KaBuM; os outros nunca repetem a KaBuM nem loja já usada no dia, revezando as grandes marcas (`AUTO_STORES`: adidas, Friopeças, Centauro, Fast Shop; ordem gira por dia) nos destaques (inclui a vitrine adidas) e nos maiores descontos da loja (`/api/feed/ofertas?fonte=loja&lojas=`).
- **Vitrines:** no máximo 2 produtos por loja (completa com mais da mesma loja só se faltar), prioridade para produto em mais de uma loja (`store_over` e bônus em `refresh_home_curation`); exclua itens técnicos/peças por `home_sections.exclude_terms`.
- **Preços em destaque:** `apps/ingest/scripts/refresh-prices.ts` (GitHub Actions a cada 3 h) confere direto na loja (API VTEX ou JSON-LD, `livePrice` em `packages/affiliates`) só as ofertas que aparecem (vitrines, topo, posts de 14 dias) e grava só o que mudou; o gatilho `offers_live_price_guard` faz a correção valer 6 h sobre o feed atrasado. Não amplie para o catálogo todo sem pensar no plano gratuito.
- **Tipos de post do Studio** (`studio_posts.kind`/`extra`): oferta, comparar lojas (produto em 2+ lojas com 5%+ de diferença; `/api/feed/ofertas?min_lojas=2`), comparar modelos (2–3 parecidos, `/api/feed/parecidos/{slug}`), cupons (`/api/feed/cupons`; **o código do cupom nunca aparece no post**, nem na arte nem na legenda: só no site, para a compra passar pelo link de afiliado). Textos em `worker/ai/copy-kinds.ts`, artes em `src/render/templates-kinds.tsx`. Horários: até 8 por dia, cada um com tipo fixo (Cupons é um tipo como os outros; não existe mais "dia dos cupons") ou "variado" (1º do dia oferta, depois alterna comparar lojas/oferta/comparar modelos, nunca cupons) e formato; **plano da semana** (`auto.week`: dia → célula por horário com tipo/formato ou "off"). Story e Reels levam na arte a caixa de link `listaoferta.com.br/links` (`LinkBox`; a API da Meta não permite adesivo de link). Blog: `blog.week` (dia → horas, 1 post por hora); assuntos usados vão para `blog.done` ("Já criados") e fotos usadas para `blog.usedPhotos` (nunca repetir foto).
- **Reels** (formato `reels`): vídeo de 9 s gerado no GitHub Actions (`scripts/reel-video.ts`: os mesmos modelos com `i.anim` → `src/render/anim.ts`, quadros Satori sem desfoque de sombra, ffmpeg instalado só quando precisa), salvo em `studio_posts.video_url`; publicado como REELS no Instagram e `video_reels` na Página. O vídeo é pedido sozinho ao Aprovar e ao Publicar (Reels sem vídeo fica "agendado" e é publicado quando o vídeo chega, no `PUT /video`; sem vídeo em 45 min vira erro); o automático tenta de novo o vídeo que falhou. **Reels + Story** (`extra.alsoStory`, opção de formato nos horários): o mesmo vídeo também vai como Story no Instagram e `video_stories` na Página. O painel precisa de `media-src` no CSP (`public/_headers`) para tocar o vídeo do Supabase.
- **Posts do Studio:** na criação e na publicação, `verifyAtStore` confere na loja (não no banco) se o produto existe e tem estoque; o post nasce com o preço da loja e não publica se o preço subiu.
- **Blog automático (Studio → aba Blog):** dias/horário/fila de assuntos em `studio_brands.blog`; o Worker dispara `blog-auto.yml` (scripts/blog-generate.ts): palavra-chave inédita, 1.200+ palavras (aprofunda seção por seção), title ≤ 60, description 110–160, FAQ, fotos de banco gratuito com temas amplos ("gamer", "christmas gifts"): StockSnap via Openverse, Pexels com `PEXELS_API_KEY`, Openverse geral; WebP no Storage `blog` (`scripts/blog-photos.ts`; trocar fotos de posts publicados: `scripts/blog-images.ts`). Posts em `public.blog_posts` (o site junta com os MDX em `lib/blog.ts`); `POST /api/feed/blog` valida o SEO de novo. Automático: `perDay` posts (1–5) em cada dia escolhido, num só job em sequência; "Gerar agora" sem limite (tira o assunto da fila na hora, para pedidos em paralelo não repetirem).
- **Produtos no blog:** só ativos, com foto REAL (sem placeholder/"ilustrativa"; foto quebrada é apagada pela rotina de preços) e preço válido (`blogProductOk` em `lib/blog-rules.ts`); fixado que sai do ar dá lugar ao da busca. Blocos de ofertas com variedade (`diversify`: 1 por modelo, até 2 por marca) e lojas parceiras primeiro (`BLOG_PRIORITY_STORES`: adidas, Centauro, KaBuM!). Seleção por **personas x tipos de produto** (as 4 personas da home): a IA devolve as personas do tema e os tipos de produto de cada uma (`personas`, `groups`, `mix` no plano de `blog-generate.ts`); cada tipo vira 1 bloco (4 produtos), intercalando personas, até 8 blocos. Tema de vários produtos (presentes, Natal): mínimo 2 tipos por persona, completando com `PERSONA_FALLBACK`. Tema de um produto só (tênis): o mesmo produto por persona ou um bloco único. Teste sem publicar: `blog-auto.yml` com `dry=true`. Post que não é sobre criança tira produto infantil (`excluir="infantil,kids,..."` nos blocos, `notExcluded`).
- **Fotos "noimage" da Awin** (Fast Shop): a importação usa a foto da loja; `apps/ingest/scripts/fix-images.ts` busca a real pela API VTEX.
- **Agendamentos do GitHub atrasam horas:** o cron do Studio (`worker/github.ts`, segredo `GITHUB_DISPATCH_TOKEN`) dispara studio-auto, preços, links, Awin e blog na hora.
- **Links mortos:** `apps/ingest/scripts/check-links.ts` (GitHub Actions diário, ~4 mil ofertas, as mais antigas primeiro) marca `offers.link_dead_at` quando a loja dá 404/410; o gatilho `offers_dead_link_guard` mantém essas ofertas fora do estoque mesmo que o feed insista. Para uma loja: `--store=nome`.
- **Destaques Amazon** (sem API da Amazon): curadoria manual no Studio (aba Amazon: link do SiteStripe + nome + foto opcional) → `public.amazon_picks` via `/api/feed/amazon`; faixa `AmazonPicks.astro` na home, saída `/go/a/{ASIN}` com a tag `listaofert059-20` (`lib/amazon.ts`). **Sem preço e sem robô lendo o site da Amazon** (contrato do Associados: preço só pela API oficial, que libera após 3 vendas em 180 dias); quando houver API, trocar por importação automática.
- **Loja por horário no Studio:** `AutoSlot.store` (`STORE_CHOICES`: KaBuM, adidas, Centauro, Fast Shop, Friopeças, Motorola, Eudora) fixa a loja do post daquele horário; sem oferta boa da loja, cai no revezamento normal.
- **Curadoria diária com IA** (`apps/studio/scripts/home-curate.ts`, `home-curate.yml`, disparada pelo cron do Studio às 08:20 UTC): a IA lista temas em alta (lançamentos, séries, datas) e escolhe, só entre produtos reais (`search_products`) das categorias desejo (perfume, notebook, gamer, tênis, celular, fone sem fio, air fryer, vestido/casaco, TV, secador e eletroportáteis, livros) e com marcas boas (`GOOD_BRANDS`, inclui Lenovo), 3 por persona e listas para as vagas 2 (caro, R$ 1.500+) e 3 (médio) do topo. Grava ids em `public.home_ai_picks`; `refresh_home_ai` monta `section:destaques-ia` (a home usa no lugar das persona-* quando tem 8+; **perfume do Cebolinha sempre em 1º quando existir**) e `refresh_home_hero` usa a IA antes da regra fixa da vaga. Teste sem gravar: workflow com `dry=true`.
- **Perfume do Cebolinha:** sempre na "Até R$ 500" quando existir (`home_sections.pin_terms`).
- **Ofertas adidas (3ª vitrine, ao lado da KaBuM!):** key `adidas` em `home_sections`, só adidas (`stores`), botão preto especial; mix por `hit_terms` (tênis ícones e de corrida, chuteira, camisa de time, jaqueta, moletom...), sem infantil.
- **Ofertas do momento (topo):** 3 vagas em `public.home_hero` vindas da curadoria da IA (`home_ai_picks` kind hero: 1 = achado R$ 60–400, 2 = caro R$ 1.500+, 3 = médio R$ 250–1.500), sorteando entre os 3 primeiros ativos de cada lista a cada `refresh_home_hero` (cron 2 h). **Sem o perfume do Cebolinha no topo** (pedido do dono, 05/12/2026). Sem IA, valem as regras fixas de cada vaga (regex); sem vagas, `pickHeroDeals`.
- **Cupons em destaque:** até 2 da KaBuM (o melhor + o de menor valor), depois 1 por loja — `homeCoupons`.
- **Logos:** pré-ajustados por `node apps/web/scripts/logos.mjs` (corta margens, salva em `public/logos`); encaixe em níveis pela proporção em `lib/logos.ts`; logo branco ganha caixa escura (nunca escurecer o logo). Rode o script quando entrarem lojas novas.
- **Não repetir cupons** (`dedupeCoupons` em `lib/catalog.ts`; home mostra 1 por loja).
- **Faixas de lojas/marcas só com lojas que têm produtos** (`stores.has_products`, atualizado em `refresh_home_curation`). Ex.: China in Box (só cupom) não aparece.

## LGPD
Política em `/privacidade` (manter alinhada ao que o código coleta). Barra de cookies em `CookieConsent.astro`: scripts de estatística/marketing só carregam se `window.loConsent` permitir (evento `lo:consent`). Google Tag Manager (GA4 dentro dele) em `Analytics.astro`: Modo de Consentimento v2, tudo negado por padrão, GTM só carrega após aceitar Estatística/Marketing. Retenção: cron `lgpd_cleanup`.

## GA4 (eventos)
Script central em `components/Analytics.astro` (via `gtag`, Tag do Google no GTM). Marque no HTML, não escreva código por página:
- `data-ga-item='{...}'` no link do produto (use `gaItem`/`gaItemFromDoc` de `lib/ga.ts`); `data-ga-list="Nome"` no contêiner da lista → `view_item_list` e `select_item`;
- links `/go/` com `data-ga-store`/`data-ga-price` → `ir_para_loja` (conversão principal); `[data-coupon]` → `revelar_cupom`; `<GaEvent name params />` para eventos da página (`view_item`, `search`);
- outros: `copiar_cupom`, `generate_lead` (alerta, sem e-mail), `filtrar`, `clique_link` (/links). Nunca enviar dado pessoal.

## Planejamento
- **Roadmap e prioridades:** [docs/roadmap.md](docs/roadmap.md). Seguir a ordem das fases e marcar o status nos checkboxes.
- Matching e deduplicação: [docs/plano-matching.md](docs/plano-matching.md)
- Deploy: [docs/deploy-cloudflare.md](docs/deploy-cloudflare.md)

## Cuidados
- **Depois de todo deploy do site:** `node apps/web/scripts/smoke.mjs` (home, categorias, busca, cupons e produtos reais). Ao mudar o banco (FK, colunas), teste também a página de produto.
- **Embeds do Supabase:** products tem duas FKs para categories (category_id e root_category_id); use `categories!category_id(...)`.
- **Segredos:** use `wrangler secret put` via Bash com `printf '%s'`. No PowerShell o pipe adiciona BOM e corrompe a chave.
- O papel anon do Supabase tem timeout de 3 s. Consultas pesadas vão para o `home_cache`, atualizado pelo pg_cron.
- **Catálogo enxuto (banco grátis de 500 MB; estourou em 10/12/2026 com 315 mil ofertas):** na importação (`upsertOffers` em `apps/ingest/src/sync.ts`, rpc `offer_import_prepare`) e na limpeza do pg_cron a cada 6 h (`catalog_cleanup`): fora de estoque não entra e a que esgota é apagada; link morto é apagado e bloqueado 90 dias (`offer_blocks`); nada abaixo de R$ 20 (`MIN_PRICE`); **1 oferta por modelo** em cada loja (cores/tamanhos/opções viram listas em `offers.variants`, mostradas na página do produto; `VariantCollector` na Awin, opções de mesmo preço na Lomadee); até `stores.max_products` (padrão 10 mil) por loja, ficando os que mais saem (cliques em 90 dias, vendidos em 2+ lojas), depois a marca própria (`stores.own_brands`), depois o desconto. Produto sem oferta há 7 dias é apagado e o slug vira 301 para a categoria (`product_gone`). Exclusões em massa: `offers_bulk_delete` (recalcula cada produto 1 vez).
- **Plano gratuito do Supabase:** o limite de disco (Disk IO) esgota com carga contínua e o banco fica lento por horas (aconteceu em 30/11/2026, por robôs nos filtros). Por isso:
  - páginas ficam no cache de borda com `s-maxage` de 30–60 min, e o middleware entrega cópia vencida (até 2 dias) se o banco demorar mais de 2,5 s;
  - robôs não acessam combinações de filtros, e robôs de SEO pesados são bloqueados (`lib/bots.ts`, `robots.txt.ts`);
  - rotinas do pg_cron rodam a cada 2–3 h; não volte para 30 min sem necessidade.
- SQL com regex (`\m`, `\M`) deve ser escrito com a ferramenta Write, nunca gerado via shell.
