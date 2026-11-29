# ListaOferta

Comparador de preços e cupons (Brasil). Monorepo pnpm + Turborepo:
- `apps/web`: Astro 7 (SSR) no Cloudflare Workers (`listaoferta-web`), domínio www.listaoferta.com.br
- `apps/ingest`: Worker de importação de afiliados (Lomadee) com Queues e crons, plano gratuito
- `packages/db`: migrações Supabase (`supabase db push --remote`; nunca usar a stack local)
- `packages/affiliates`: adaptadores de redes de afiliados

Comunicação com o usuário em português. Poucos passos de cada vez.

## Planejamento
- **Roadmap e prioridades:** [docs/roadmap.md](docs/roadmap.md). Seguir a ordem das fases e marcar o status nos checkboxes.
- Matching e deduplicação: [docs/plano-matching.md](docs/plano-matching.md)
- Deploy: [docs/deploy-cloudflare.md](docs/deploy-cloudflare.md)

## Cuidados
- **Segredos:** use `wrangler secret put` via Bash com `printf '%s'`. No PowerShell o pipe adiciona BOM e corrompe a chave.
- O papel anon do Supabase tem timeout de 3 s. Consultas pesadas vão para o `home_cache`, atualizado pelo pg_cron.
- SQL com regex (`\m`, `\M`) deve ser escrito com a ferramenta Write, nunca gerado via shell.
