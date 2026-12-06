# Roadmap ListaOferta — melhorias (planejado em 29/11/2026)

Ordem de execução por prioridade. Cada fase deve ir para produção antes de começar a próxima.
Status: `[ ]` pendente · `[~]` em andamento · `[x]` feito.

| Prioridade | Fase | Por quê | Esforço |
|---|---|---|---|
| **P0** | 1. Ajustes rápidos de design: mobile, header, carrossel de categorias | Ganho visível imediato, sem depender de dados | 1–2 dias |
| **P1** | 2. Categorização própria com categorias e subcategorias | Hoje é o maior problema de qualidade (ex.: `/c/celulares` sem celular nenhum) | 4–6 dias |
| **P1** | 3. Filtros melhores | Depende da nova taxonomia (filtros por subcategoria e atributo) | 3–4 dias |
| **P2** | 4. Busca com dropdown de multirresultados | Depende da taxonomia (sugerir categorias e subcategorias) | 2–3 dias |
| **P3** | 5. Redesign profundo, moderno e high tech | Melhor fazer com a estrutura de navegação já definida | 5–8 dias |
| **P4** | 6. Deduplicação, alertas, lojas, segurança e SEO | Catálogo limpo e base para crescer | feito |
| **P5** | 7. Blog de conteúdo ([blog.md](blog.md)) e schema em todo o site | Tráfego orgânico de cauda longa e conversão | feito |

---

## Diagnóstico (29/11/2026)

**Por que `/c/celulares` não tem celulares:**
1. **Faltam dados, não só classificação.**
   - Nenhuma loja do catálogo atual vende smartphones em volume.
   - As lojas de tecnologia que existem (Honor, Lenovo, Dyson) têm **0 ofertas importadas**. Elas não retornam produtos em `/affiliate/products`, ou não estão aprovadas para o canal. Isso precisa ser investigado na Lomadee.
2. **A classificação por palavra-chave gera falsos positivos.** Os 21 itens em Celulares são, entre outros:
   - "Fisher-Price Celular dos Animais" (brinquedo).
   - Mousepads que "carregam smartphone".
   - Livros ("Nação Smartphone", "O Poço do Visconde", que casa com "poco").
   - Hot Wheels "Mario Galaxy", que casa com "galaxy".

**Distribuição atual:**

| Categoria | Produtos |
|---|---|
| Moda | 42,5 mil |
| Livros | 25,6 mil |
| Ferramentas | 7,4 mil |
| Casa | 5,2 mil |
| Calçados | 4,2 mil |
| … | … |
| TV e Áudio | 84 |
| Acessórios de celular | 58 |
| Celulares | 21 |

Ou seja, o catálogo é concentrado. O menu não deve exibir categorias vazias ou quase vazias.

---

## Fase 1 — Ajustes rápidos de design (P0) — feito em 29/11/2026

Também corrigido nesta fase: erro "Não foi possível buscar agora". A busca estourava o tempo limite do banco quando ele estava ocupado (sync das 9h/21h UTC). Correções:
- `search_products` reescrita com índices, facetas pré-calculadas e no máximo 4000 candidatos.
- Correção de erro de digitação via `search_words`.
- Chamada via chave de serviço, com uma nova tentativa.
- Página de erro fora do cache.

- [x] **Navegação por categoria em uma linha, em carrossel**, no desktop e no mobile.
  - Rolagem horizontal com scroll-snap, setas no desktop e fade nas bordas.
  - Ícone ou miniatura e nome de cada categoria.
  - Substitui a barra atual e a grade da home. A grade grande fica só na página `/categorias`.
- [x] **Header novo.**
  - Desktop: logo · busca larga central · links "Cupons" e "Lojas" · botão "Categorias", que abre o mega menu com subcategorias (o mega menu fica pronto na Fase 2).
  - Mobile: header compacto e fixo no scroll, com logo, ícone de busca (abre busca em tela cheia) e menu hambúrguer (drawer com as categorias).
- [x] **Revisão do mobile.**
  - Grid de produtos em 2 colunas.
  - Cards de cupom em largura total.
  - Na home, as duas colunas viram uma: destaques e depois cupons, com abas.
  - Filtros da busca num drawer ("Filtrar" e "Ordenar" fixos no rodapé).
  - Áreas de toque com pelo menos 44 px e fontes legíveis.
  - Sem scroll horizontal acidental.
- [x] **Esconder categorias com menos de N produtos** (ex.: 30) no menu e no carrossel. A página continua acessível pelo link direto.
- [~] Testar em 360 px, 390 px, 768 px e 1280 px, e rodar o Lighthouse mobile (meta: performance ≥ 90 e CLS < 0,05).

## Fase 2 — Categorização própria com subcategorias (P1) — feito em 29/11/2026

**Como funciona hoje:**
- **Fonte da verdade:** `packages/db/taxonomy/taxonomy.json`. Define 18 principais e 93 subcategorias, com estes campos:
  - palavras a favor (`kw`), de exclusão (`neg`) e exigidas (`req`);
  - ramo da loja (`store`);
  - lojas indicadas (`storeHints`), com `exclusive` e `weight`.
- **Classificador:** `classify_product(título, categoria da loja, loja)` no banco, espelho de `packages/db/taxonomy/classify.mjs`. Tabela de pontos:
  - título: 7 pontos, ou 12 nas 3 primeiras palavras;
  - categoria informada pela loja/feed: 6;
  - loja indicada: 8 (ou o `weight` definido);
  - ramo da loja: 4.
  - Mínimo de 4 pontos para classificar.
- **Para mudar regras:**
  1. Edite o `taxonomy.json`.
  2. Teste com o script de avaliação contra o catálogo.
  3. Rode `node packages/db/taxonomy/build.mjs` para gerar a migração e faça `db push`.
  4. Rode `node packages/db/taxonomy/reclassify.mjs`. Ele compara banco × JS, reclassifica em paralelo e atualiza os caches.
- **No banco:**
  - `products.root_category_id` é a principal, mantida por gatilho.
  - A contagem da principal soma as subcategorias.
  - Vitrine e filtros são pré-calculados também por subcategoria.
- **URLs na raiz:** `/{principal}` e `/{principal}/{sub}`.
  - `/c/...` (formato anterior) redireciona com 301.
  - `/{sub}` sem a principal também redireciona.
  - Nomes reservados ficam em `packages/db/taxonomy/reserved.json` e são checados pelo `build.mjs`.
- **Navegação:**
  - O mega menu mostra as subcategorias.
  - No mobile, o menu tem as principais expansíveis.
  - Na página da categoria, as subcategorias aparecem em chips.
- **Títulos com entidades HTML** (`&#xF3;`) são decodificados no banco e na importação.
- **Pendentes:**
  - conjunto rotulado de ~300 títulos para medir acurácia;
  - juiz de IA para os casos de baixa pontuação.

### 2.1 Taxonomia própria, em 2 níveis (3 quando fizer sentido)

A taxonomia é **nossa**, independente da Lomadee: as redes de afiliados mandam categorias inconsistentes, ou nenhuma. Referências de organização:

- **KaBuM:** departamentos → categorias → subcategorias, com filtros técnicos por subcategoria.
- **Norauto (peças auto):** organização por sistema do carro (freios, filtros, suspensão…).
- **A Sua Farmácia Online:** organização por necessidade (dor e febre, digestão, pele…).
- **Cecotec:** poucos departamentos, bem visuais, com imagem por subcategoria.

Proposta inicial, a ajustar com os dados reais:

| Principal | Subcategorias |
|---|---|
| Celulares e Smartphones | Smartphones · Capas e películas · Carregadores e cabos · Fones de ouvido · Smartwatches |
| Informática | Notebooks · Monitores · Periféricos (mouse, teclado, mousepad) · Armazenamento · Componentes · Impressoras |
| Games | Consoles · Jogos · Acessórios gamer · Cadeiras gamer |
| TV, Áudio e Vídeo | TVs · Soundbars e caixas de som · Fones · Streaming |
| Eletrodomésticos | Geladeiras · Fogões e cooktops · Lavadoras · Ar-condicionado e ventilação · Aspiradores e robôs |
| Eletroportáteis | Cozinha (airfryer, liquidificador, cafeteira) · Cuidados pessoais (secador, barbeador) · Passadoria |
| Casa e Decoração | Móveis · Cama, mesa e banho · Decoração · Organização · Utilidades de cozinha · Iluminação |
| Ferramentas e Construção | Ferramentas elétricas · Ferramentas manuais · Medição e inspeção · Jardim · Material de construção |
| Automotivo | Peças por sistema (freios, filtros, suspensão, iluminação) · Pneus e rodas · Acessórios · Som automotivo · Óleos e fluidos |
| Moda Feminina | Roupas · Moda praia · Fitness · Íntima · Acessórios e bolsas |
| Moda Masculina | Camisas e camisetas · Calças e bermudas · Ternos e blazers · Íntima · Acessórios |
| Moda Infantil | Menina · Menino · Bebê |
| Calçados | Tênis · Sapatos · Sandálias e chinelos · Botas · Infantil |
| Esporte e Fitness | Academia e musculação · Ciclismo · Corrida · Camping · Suplementos |
| Bebês e Brinquedos | Carrinhos e cadeirinhas · Enxoval · Brinquedos por idade · Colecionáveis |
| Beleza e Perfumaria | Perfumes · Maquiagem · Cabelos · Pele (dermocosméticos) |
| Farmácia e Saúde | Medicamentos isentos de prescrição · Vitaminas e suplementos · Primeiros socorros · Bem-estar íntimo |
| Livros | Literatura · Infantil · Técnicos e didáticos · HQs e mangás · Religião · Autoajuda |
| Pet | Cães · Gatos · Outros |
| Mercado e Bebidas | Alimentos · Bebidas · Vinhos e destilados |

### 2.2 Modelo de dados

- Usar `categories.parent_id`, que já existe no schema, e `path` (`celulares/smartphones`).
- O produto recebe a **subcategoria**. A página da principal agrega as filhas.
- `category_counts` passa a retornar a árvore com as contagens. A home e o menu usam a árvore pré-calculada no `home_cache`.
- URLs:
  - `/c/celulares` para a principal.
  - `/c/celulares/smartphones` para a subcategoria.
  - Redirect 301 das URLs antigas, se algum slug mudar.

### 2.3 Classificador melhor (por pontuação, não "primeiro que casa")

Hoje basta uma palavra casar. O novo classificador soma sinais e escolhe a categoria com maior pontuação:

1. **Palavras positivas com peso**, com fronteira de palavra (`\m…\M`).
2. **Palavras negativas e exclusões por categoria.** Exemplos:
   - Celulares exclui `brinquedo|pelucia|hot wheels|mousepad|livro|capa para|pelicula`.
   - "Para celular" aponta para Acessórios, não para Smartphones.
3. **Sinal da loja.**
   - Segmento da loja e mapa manual `store_category_hints`, por exemplo: Livrarias Curitiba → Livros, Toymania → Brinquedos, Honor → Celulares.
   - Esse sinal tem peso alto e serve de desempate.
4. **Categoria da rede de afiliados**, quando vier no feed, via tabela de mapeamento `network_category_map`.
5. **Padrões estruturais:** ISBN/EAN 978 é livro; "128GB/256GB + 5G" é smartphone; "aro 15", "205/55" é pneu.
6. **Abaixo de um limiar, sem categoria.** Esses produtos ficam numa fila de revisão, e mais tarde vão para o juiz de IA (Haiku em lote) do plano de matching.
7. `category_locked` continua permitindo correção manual.
8. **Conjunto de teste:** ~300 títulos rotulados à mão em `packages/db/tests/categorias.csv`, mais um script que mede a acurácia antes e depois de cada ajuste. Meta: ≥ 95% de acerto e 0 falsos positivos gritantes no topo das categorias.

### 2.4 Cobertura de dados (sem isso, Celulares continua vazio)

- [ ] Investigar por que Honor, Lenovo e Dyson têm 0 produtos: produtos por `organizationId`, aprovação no canal, paginação.
- [ ] Pedir aprovação na Lomadee para lojas de eletrônicos e celulares.
- [x] **Awin integrada (29/11/2026).** Publisher 3170705.
  - Lojas e cupons: Worker `listaoferta-ingest`, nos crons de sincronização.
  - Produtos: feeds CSV via GitHub Actions (`.github/workflows/awin-feeds.yml`, todo dia às 05:00 UTC), com o script `apps/ingest/scripts/awin-feeds.ts`. Teste sem gravar: `pnpm --filter @listaoferta/ingest awin:feeds -- --dry-run --feed=<id>`.
  - **Duas contas (06/12/2026):** CNPJ/MEI 3179191 tem prioridade sobre a PF 3170705, loja por loja; a loja passa para o CNPJ sozinha quando for aprovada lá. O token da API é o mesmo; a chave de feeds é por conta (`AWIN_FEED_KEY` e `AWIN_FEED_KEY_MEI`, segredos do GitHub). Sem a chave do CNPJ, os produtos vêm só da PF.
  - Entram só as lojas aprovadas. Pedir afiliação em Anunciantes → Juntar-se a programas, filtro Brasil.
  - **Poucos anunciantes BR têm feed de produtos** (7 em 29/11/2026). Os grandes (Samsung, Kabum…) podem só ter cupons e links, ou liberar o feed depois da aprovação.
- [ ] Deduplicar lojas presentes em duas redes (ex.: mesma loja na Lomadee e na Awin).
- [ ] Até lá, esconder do menu as categorias com poucos produtos (Fase 1).

## Fase 3 — Filtros melhores (P1) — feito em 29/11/2026

**Como funciona hoje:**
- **Definições:** `packages/db/taxonomy/attributes.mjs` (55 atributos, ~700 opções). Ele gera:
  - `attributes.json`, com as regras de extração;
  - `filters.json`, com os filtros por categoria, na ordem de exibição, para o site.
- **Regras:** cada atributo é uma lista de opções `[valor, regex]` aplicada ao título; vale a primeira que casar. O atributo da principal vale para as subcategorias, e a subcategoria pode redefinir.
- **No banco:**
  - `products.attrs` (jsonb, índice GIN), com as regras em `category_attributes`;
  - `extract_attrs()` e o gatilho `products_zz_attrs`, para que os produtos novos já saiam com atributos.
- **Na tela:**
  - os 3 primeiros filtros ficam abertos, depois vêm preço (faixas pelos quartis), desconto mínimo, "só lojas com cupom" e loja;
  - as contagens são disjuntivas;
  - os filtros também ficam pré-calculados no `home_cache`.
- **Parâmetros de URL:**
  - o nome do atributo (ex.: `?memoria_ram=32+GB&cor=Preto`);
  - `preco_min`/`preco_max`, `desconto_min`, `com_cupom=1`, `loja`.
- **Para mudar regras:** edite `attributes.mjs` → `node attributes.mjs` → `node build.mjs` → `db push` → `stage.mjs` + migração de apply → refresh.
- **Pendentes:**
  - "Moda só com cupom" ainda leva cerca de 5 s; pré-calcular `has_coupon` no produto;
  - usar marca e categoria dos feeds (`offers.brand`/`category_hint`) quando vierem.
- **Página de cupons:** filtro por tipo (com código/oferta) e loja na lateral, com busca de loja, em gaveta no celular.

- [ ] **Filtros dependentes da categoria**, com configuração por subcategoria:
  - Smartphones: armazenamento, RAM, 5G, marca.
  - TVs: polegadas, resolução.
  - Calçados e moda: tamanho, cor, gênero.
  - Eletro: voltagem (110/220/bivolt), capacidade.
  - Pneus: medida e aro.
- [ ] **Extração de atributos do título e da descrição na importação**, com regex por subcategoria, em `products.attrs jsonb` com índice GIN. Exemplos: `128GB`, `bivolt`, `55"`, `tam 42`.
- [ ] **Filtros comuns:**
  - Faixa de preço com histograma ou atalhos ("até R$ 100", "R$ 100–300"…).
  - Desconto mínimo (10%, 30%, 50%+).
  - Loja e marca, com busca dentro da lista.
  - "Só com cupom" (lojas que têm cupom ativo).
  - "Frete grátis", se vier no feed.
- [ ] **UX dos filtros:**
  - Chips de filtros ativos no topo com "limpar tudo".
  - Contagens em cada opção, sem opções que zeram o resultado.
  - Drawer no mobile.
  - Atualização sem recarregar a página (partial, como nos destaques da home).
- [ ] **Desempenho e SEO:**
  - Facetas calculadas sobre a categoria, com subset menor que a tabela inteira, para manter o MISS abaixo de 1 s.
  - Páginas filtradas com `noindex`, exceto combinações que valem SEO (ex.: `/c/celulares/smartphones?marca=samsung` vira página "Smartphones Samsung").

## Fase 4 — Busca com dropdown de multirresultados (P2) — feito em 29/11/2026

**Como funciona hoje:**
- **RPC `search_suggest(q)`, numa chamada só,** devolve:
  - termos: completa a última palavra só com combinações que existem em produtos;
  - categorias: pelo nome e pelas mais frequentes nos resultados;
  - marcas: atributo marca;
  - lojas, com quantidade de cupons;
  - 6 produtos com foto, preço e desconto;
  - correção de digitação.
- **Palavra curta** ("cam") busca produtos pela completação mais frequente ("camiseta").
- **`SearchBox.tsx`:**
  - ao focar sem texto: buscas recentes (localStorage) e categorias populares;
  - destaque do trecho digitado;
  - teclado (↑ ↓ Enter Esc) e ARIA combobox;
  - "Ver todos os resultados".
- **Pendentes:**
  - `search_log` para "buscas em alta" e para as buscas sem resultado;
  - página `/loja/[slug]`.

**Curadoria da home (29/11/2026):**
- **Faixa "Cupons das suas lojas favoritas"** (`stores:featured`), com a cor da marca extraída do logo.
- **Cupons por nota** (`coupons.score`), 1 por loja.
- **Vitrines editáveis** em `public.home_sections` (Supabase → Table Editor):
  - categorias, palavras de destaque (`boost`), faixa de preço, itens por categoria;
  - produtos fixados (`pinned`).
- **Peso da loja** em `stores.tier` (3 = grande, 0 = fora da home).
- **Recálculo:** `refresh_home_curation()` pelo pg_cron, nos minutos 5 e 35.

Referências: **Farfetch** e **Decathlon**. O dropdown mostra grupos: sugestões de termos, categorias, marcas e lojas, e produtos com foto e preço.

- [ ] **RPC única `search_suggest(q)`** que retorna, numa só chamada e em menos de 150 ms:
  - `terms` (3–5): completar o termo, com base nos títulos e nas buscas populares.
  - `categories` (até 4): categoria e subcategoria, com contagem. Ex.: "tênis" → Calçados › Tênis (1.230).
  - `brands` (até 4) e `stores` (até 3, com logo; a loja leva à página dela e aos cupons).
  - `products` (até 6): miniatura, título, menor preço e desconto.
  - `coupons` (até 2), quando a busca casa com uma loja que tem cupom.
- [ ] **Layout:**
  - Desktop: painel de duas colunas, com termos, categorias e lojas à esquerda e produtos em grade à direita.
  - Mobile: tela cheia, com grupos empilhados.
  - Destaque do trecho digitado. Rodapé "Ver todos os N resultados para 'x'".
- [ ] **Busca vazia (ao focar):** buscas recentes (localStorage), buscas em alta e categorias populares.
- [ ] Navegação completa pelo teclado (↑↓, Enter, Esc), ARIA combobox, debounce de 150 ms e cancelamento de requisições antigas.
- [ ] **Registro das buscas** (`search_log`: termo, resultados, clique), anônimo. Alimenta "em alta", sinônimos e buscas sem resultado.
- [ ] Página `/loja/[slug]` com as ofertas e cupons da loja, que é o destino das sugestões de loja.

## Fase 5 — Redesign profundo, moderno e high tech (P3) — em andamento (29/11/2026)

**Feito na etapa 1 (sistema + home):**
- **Skills:** taste skill (`leonxlnx/taste-skill@design-taste-frontend`) como principal e `frontend-design` como apoio.
  - Regras da taste skill que conflitam com pedidos do usuário (carrossel, efeitos fora de site de tecnologia) seguem o pedido do usuário.
- **Tipografia:** Sora (títulos, preços, números) e Manrope (texto), hospedadas no site.
- **Tokens:** `electric` `#3d8bff` (só brilhos), `paper` `#f5f7fb`.
- **Microinterações (uma família):** `.lift` sobe 2px, `.zoom-img` amplia 1.03, `.press` no clique; entrada do hero uma vez (`data-enter`).
- **Hero tech:**
  - grade com brilho que segue o ponteiro;
  - números que sobem (`data-count`);
  - "Ofertas do momento" com produtos reais.
- **Categorias (inspiradas no Chroma Grid, recriadas):** foto fria que ganha cor e brilho na cor da categoria sob o ponteiro.
- **Lojas (inspiradas no Expanding Grid, recriadas):** no computador o bloco cresce e mostra o melhor cupom; no celular, carrossel.
- **Card de produto novo:** fundo `paper`, preço em Sora tabular, "N lojas comparadas".
- **React Bits:** só inspiração; nenhum código do Pro.

**Etapa 2 (29/11/2026):**
- **Imagem padrão por tipo de produto** (ícones Lucide, "Imagem meramente ilustrativa") quando falta a foto ou ela quebra: `ProductImage.astro` + `lib/illustration.ts`.
- **Busca do banner:** o mesmo `SearchBox` do topo (`variant="hero"`), com o mesmo dropdown.
- **Hero:** "O menor preço de N lojas, com cupom, em uma busca".
- **Lojas parceiras:** duas faixas de logos em movimento contínuo, com pausa (`LogoLoop.astro`).
- **Página de produto nova:**
  - foto, ficha técnica (atributos), quadro do menor preço;
  - comparação com selo de "menor preço";
  - gráfico do histórico (`price_history`), cupons das lojas e produtos parecidos.
- **Visual novo no resto:** cabeçalhos tech em categoria, busca e cupons; rodapé novo.


- **Skills de design: usar todas, uma a uma, em cada entrega.**
  - **A principal é a taste skill.** Instalar antes de começar, procurando com a skill `find-skills`.
  - **As demais são secundárias:** `design:design-critique`, `design:design-system`, `design:accessibility-review`, `design:ux-copy`, `artifact-design` e as que estiverem disponíveis.
  - **Em conflito, decidir caso a caso, quase sempre a favor da taste skill.** A exceção é acessibilidade com impacto real (contraste, teclado, leitor de tela). Registrar a decisão no PR ou no commit.
- **Referências:**
  - **Categorias:** estilo [Chroma Grid](https://reactbits.dev/components/chroma-grid). Cards com imagem que ganham cor e brilho seguindo o cursor, com gradiente por categoria. No mobile, sem hover: cor fixa e leve animação ao entrar na tela.
  - **Marcas e lojas:** [Expanding Grid](https://pro.reactbits.dev/docs/components/expanding-grid), com menos itens (6–8 marcas ou lojas em destaque). O card expande e mostra o logo, o cupom ativo e as melhores ofertas.
  - **Outras ideias:** [React Bits Pro](https://pro.reactbits.dev/docs/components) e [motionsites.ai](https://motionsites.ai/). Hero com movimento sutil, contadores animados, microinterações nos cards de oferta e cupom, transições de página (View Transitions do Astro).
- **Regras para não piorar o site:**
  - Componentes animados como ilhas React com `client:visible`, carregados só onde aparecem.
  - Respeitar `prefers-reduced-motion`.
  - Manter a paleta oficial: azul-marinho `#03183a`, azul `#164e86`, amarelo `#f7a401`, creme `#fff9ee`.
  - Orçamento: JS da home menor que 120 kB gzip, LCP menor que 2,5 s no mobile, CLS menor que 0,05.
  - React Bits (gratuito) tem licença MIT. **React Bits Pro é pago:** é preciso comprar a licença antes de usar o código do Pro, ou recriar o efeito por conta própria só como inspiração.
- **Entregas, nesta ordem:**
  1. Design system: tokens, tipografia, cards, botões, estados.
  2. Home.
  3. Páginas de categoria e de busca.
  4. Página de produto (comparação de preços entre lojas e histórico de preço em gráfico).
  5. Cupons e lojas.

## Fase 6 — Deduplicação, lojas, alertas, segurança e SEO (P4) — feito em 29/11/2026

- [x] **Deduplicação** (ver [plano-matching.md](plano-matching.md))
  - Variações de tamanho, cor e voltagem e o mesmo item em lojas diferentes viram 1 produto: 107 mil → cerca de 51 mil.
  - `product_group_key` e `match_offers` (GTIN → chave de grupo → novo).
  - Os slugs antigos dão 301 (`product_redirects`).
  - Atributos guardados em lista ("cores disponíveis").
  - Ofertas agrupadas por loja na página do produto.
- [x] **Filtro "só lojas com cupom" rápido:** `products.has_coupon`, atualizado a cada 30 min. Moda com cupom: de 5 s para menos de 1 s.
- [x] **Registro de buscas** (`search_log`: só o termo e o total, sem dado pessoal)
  - "Buscas em alta" no dropdown.
  - `home_cache[search:misses]`: o que procuram e não acham (bom para decidir afiliações). Leitura só com a chave de serviço.
- [x] **Página da loja** `/loja/{slug}`: cupons e produtos com filtros, no sitemap. As faixas de lojas e as sugestões apontam para ela.
- [x] **Alertas de preço por e-mail** (Resend): dupla confirmação e disparo pelo worker de importação. Ativação em [alertas-de-preco.md](alertas-de-preco.md). **Ativo desde 29/11/2026** (domínio verificado no Resend; fluxo completo testado).
- [x] **Segurança**
  - RLS em todas as tabelas.
  - Funções SECURITY DEFINER só com a chave de serviço; as de leitura do site ficam numa lista branca (`public_rpc`); um gatilho aplica a regra a funções novas.
  - Cabeçalhos: CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy.
  - JSON-LD escapado contra `</script>`.
  - `/go/` só redireciona para URLs do banco.
  - A API de alertas aceita só a origem do site, tem campo-isca e limite de 30 alertas por e-mail.
- [x] **SEO**
  - Produto: BreadcrumbList, Offer com disponibilidade e URL, og:image do produto, descrição melhor e noindex sem oferta.
  - Busca: indexa só termos com 8 ou mais resultados.
  - robots.txt bloqueia `/alerta/`.
  - Sitemap com lojas.

**Para o usuário fazer (painel da Cloudflare, plano gratuito):** criar 1 regra de **Rate limiting** em Security → WAF para `/api/*` (por exemplo 60 requisições a cada 10 s por IP, com bloqueio de 10 s).

## Fase 8 — Studio: criador de posts com IA (29/11/2026)

- [x] App separado `apps/studio` (painel, API, render e banco próprios); detalhes em [apps/studio/README.md](../apps/studio/README.md).
- [x] Produto por link ou automático (desconto, foto, sem repetir); textos por IA (OpenAI) ou por regras; modelos em 4 estilos e 3 formatos (feed, story, carrossel); editor com prévia; aprovação gera PNG no Storage.
- [x] Automático configurável (posts por dia, horário, critérios, aprovação ou postar sozinho).
- [ ] Chave da OpenAI (o usuário cria).
- [ ] Fundo com IA (opção 2): código pronto, desligado.
- [ ] Conexão com o Instagram (API da Meta) e o "postar sozinho".
- [ ] SaaS: login por usuário, várias marcas, cobrança.

## Fase 7 — Depois

- Juiz de IA no matching, quando houver chave Anthropic. Ver [plano-matching.md](plano-matching.md).
- Meilisearch, se houver retorno financeiro (decisão já tomada: busca no Postgres por enquanto).
- [x] **Blog** em `/blog`, feito em 29/11/2026 (ver [blog.md](blog.md)): MDX com ofertas, produtos e cupons ao vivo, categorias, RSS, sitemap e 3 posts de exemplo. Falta o painel Keystatic (opcional).
- [x] **Schema markup automático** (`apps/web/src/lib/schema.ts`):
  - Organization e WebSite em todas as páginas;
  - Product com AggregateOffer e uma Offer por loja (vendedor, frete grátis), GTIN e atributos;
  - CollectionPage e ItemList em categorias, lojas, cupons, busca e blog;
  - BreadcrumbList e BlogPosting.
- [x] **Sitemap de produtos:** dava 500 (estourava o limite de 3 s). Agora usa a chave de serviço e um índice que cobre a consulta.
- Trocar `unsafe-inline` da CSP por nonces quando o Astro suportar isso no adaptador da Cloudflare.
