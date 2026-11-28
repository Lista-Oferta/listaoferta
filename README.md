# ListaOferta

Comparador de preços e cupons de desconto, alimentado por redes de afiliado (Lomadee, Awin, ...).

## Stack

- **apps/web**: Astro 7 (SSR) + ilhas React + Tailwind 4, rodando em Cloudflare Workers
- **apps/ingest**: Worker com Cron que coleta feeds de afiliado → Supabase
- **packages/db**: schema/migrations do Supabase (Postgres) e client tipado
- **Busca**: Postgres do Supabase (full-text + trigram + sinônimos), via RPC `search_products`/`suggest_products`
- **packages/search**: tipos do documento de busca + client Meilisearch (opcional, para o futuro)
- **packages/affiliates**: contrato comum + um adaptador por rede

## Como rodar

```bash
pnpm install
cp apps/web/.dev.vars.example apps/web/.dev.vars       # preencha as chaves
cp apps/ingest/.dev.vars.example apps/ingest/.dev.vars
pnpm dev
```

Site em http://localhost:4321. Sem as chaves, o site sobe e mostra avisos de configuração.

## Supabase

```bash
cd packages/db
npx supabase login
npx supabase link --project-ref <ref-do-projeto>
npx supabase db push          # aplica supabase/migrations
pnpm types                    # gera src/database.types.ts
```

## Deploy (Cloudflare)

```bash
cd apps/web && npx wrangler login
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put MEILI_SEARCH_KEY
pnpm build && npx wrangler deploy
```

Ou conecte o repositório no painel da Cloudflare (Workers → Create → Import a repository) com
root `apps/web`, build `pnpm build` e deploy `npx wrangler deploy`.

## Ingestão (apps/ingest)

Fluxo: **Cron a cada 2h** → sincroniza lojas e cupons → enfileira 1 job por loja na Queue →
o consumidor busca produtos (5 páginas de 100 por job, com continuação), grava ofertas,
casa ofertas com produtos pelo **GTIN/EAN** (sem GTIN → cria produto novo); os triggers do banco já atualizam a busca.
**Cron diário** marca como indisponíveis as ofertas não vistas há 48h.

A fila roda com concorrência 1 para respeitar o limite da Lomadee (60 req/min).
Queues exigem o plano Workers Paid (US$ 5/mês).

```bash
cd apps/ingest
npx wrangler queues create listaoferta-ingest
npx wrangler queues create listaoferta-ingest-dlq
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY   # e MEILI_ADMIN_KEY, LOMADEE_API_KEY, ADMIN_TOKEN
npx wrangler deploy
```

Tarefas manuais (`POST`, header `Authorization: Bearer $ADMIN_TOKEN`):

| `?task=` | O que faz |
|---|---|
| `setup-index` | Cria o índice `products` e aplica facetas/sinônimos (rodar 1x) |
| `full` | Sync completo agora (lojas + cupons + enfileira lojas) |
| `store&store=<id>` | Enfileira só uma loja |
| `coupons` | Só cupons |
| `expire` | Expira ofertas antigas |
| `reindex` | Reindexa todos os produtos |

## Rotas

| Rota | O que faz |
|---|---|
| `/` | Destaques (maiores descontos) |
| `/busca?q=` | Busca com facetas (marca, loja, categoria), faixa de preço, ordenação e paginação |
| `/produto/:slug` | Comparação de ofertas entre lojas + JSON-LD `Product/AggregateOffer` |
| `/cupons` | Cupons válidos |
| `/go/o/:id`, `/go/c/:id` | Saída para a loja: registra o clique e redireciona ao link de afiliado |
| `/api/suggest?q=` | Autocomplete |
