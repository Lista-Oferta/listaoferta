# ListaOferta

Comparador de preços e cupons de desconto, alimentado por redes de afiliado (Lomadee, Awin, ...).

## Stack

- **apps/web**: Astro 7 (SSR) + ilhas React + Tailwind 4, rodando em Cloudflare Workers
- **apps/ingest**: Worker com Cron que coleta feeds de afiliado → Supabase → Meilisearch
- **packages/db**: schema/migrations do Supabase (Postgres) e client tipado
- **packages/search**: client e configuração do índice Meilisearch (facetas, sinônimos PT-BR)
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

## Rotas

| Rota | O que faz |
|---|---|
| `/` | Destaques (maiores descontos) |
| `/busca?q=` | Busca com facetas (marca, loja, categoria), faixa de preço, ordenação e paginação |
| `/produto/:slug` | Comparação de ofertas entre lojas + JSON-LD `Product/AggregateOffer` |
| `/cupons` | Cupons válidos |
| `/go/o/:id`, `/go/c/:id` | Saída para a loja: registra o clique e redireciona ao link de afiliado |
| `/api/suggest?q=` | Autocomplete |
