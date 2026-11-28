# Passo a passo: GitHub + Cloudflare + domínio

Ordem recomendada. Cada etapa diz **onde** clicar e **o que** preencher.
Onde aparece `listaoferta.com.br`, use o seu domínio real.

---

## 0. Pré-requisitos

- Conta na Cloudflare: https://dash.cloudflare.com/sign-up
- Acesso de administrador à organização **Lista-Oferta** no GitHub
- Acesso ao painel onde o domínio foi registrado (ex.: Registro.br, GoDaddy, Hostinger)

---

## 1. Login da Cloudflare no computador (uma vez)

No Claude Code:

```
! npx wrangler login
```

O navegador abre. Clique em **Allow**. Para conferir:

```
npx wrangler whoami
```

---

## 2. Primeiro deploy do site (manual, para criar o Worker)

```bash
cd apps/web
pnpm build
npx wrangler deploy
```

No fim aparece a URL `https://listaoferta-web.<sua-conta>.workers.dev`. O site já está no ar,
mostrando os avisos de "busca não configurada" até o passo 5.

> O adaptador do Astro declara dois recursos: um KV `SESSION` (sessões) e um binding `IMAGES`.
> O wrangler cria o KV automaticamente no primeiro deploy. Se der erro, crie à mão:
> `npx wrangler kv namespace create SESSION` e cole o `id` em `wrangler.jsonc`, em `kv_namespaces`.

---

## 3. Conectar o GitHub (deploy automático a cada push)

1. Painel da Cloudflare → **Workers & Pages** → clique em **listaoferta-web**.
2. **Settings** → **Build** → **Git repository** → **Connect**.
3. Escolha **GitHub** → autorize o app **Cloudflare Workers and Pages** na organização
   **Lista-Oferta** (dê acesso ao repositório `listaoferta`).
4. Selecione o repositório **Lista-Oferta/listaoferta** e preencha:

| Campo | Valor |
|---|---|
| Production branch | `main` |
| Root directory | `/` (deixe vazio, é a raiz do monorepo) |
| Build command | `pnpm install --frozen-lockfile && pnpm --filter @listaoferta/web build` |
| Deploy command | `pnpm --filter @listaoferta/web exec wrangler deploy` |
| Non-production branch deploy command | `pnpm --filter @listaoferta/web exec wrangler versions upload` |

5. Em **Build variables** (variáveis só do build), adicione se o build reclamar da versão:
   - `NODE_VERSION` = `24` (o repositório já tem `.node-version`, normalmente não é preciso)
   - `PNPM_VERSION` = `12.23.0`, se a instalação falhar por versão do pnpm
6. **Save**. A partir daqui, todo push na `main` publica o site. Pushes em outras branches geram
   uma **versão de pré-visualização** com URL própria (bom para revisar antes de juntar).

Para acompanhar: **listaoferta-web → Deployments** (logs de cada build).

---

## 4. Domínio próprio

### 4.1 Colocar o domínio na Cloudflare

1. Painel → **Add a domain** (ou "Add a site") → digite `listaoferta.com.br` → plano **Free**.
2. A Cloudflare importa os registros DNS existentes. Confira se não falta nada (ex.: e-mail/MX).
3. A Cloudflare mostra **2 nameservers**, algo como `xxx.ns.cloudflare.com` e `yyy.ns.cloudflare.com`.
4. No painel do registrador, troque os servidores DNS pelos 2 da Cloudflare.
   - **Registro.br:** entre no domínio → **DNS** → **Alterar servidores DNS** → cole os 2 nomes → Salvar.
5. Aguarde a ativação (minutos até ~24h). A Cloudflare envia um e-mail e o domínio fica **Active**.

### 4.2 Apontar o domínio para o site (já está no código)

Os dois domínios estão declarados em `apps/web/wrangler.jsonc`, em `routes` com `custom_domain: true`.
No deploy, a Cloudflare cria o DNS e o certificado HTTPS automaticamente.
O domínio precisa estar **Active** (passo 4.1); com ele pendente, o deploy falha.

Se o deploy reclamar de registro DNS existente: domínio → **DNS → Records** → apague os registros
`A`, `AAAA` ou `CNAME` de `listaoferta.com.br` e `www` (os de e-mail, como `MX` e `TXT`, ficam) e faça o deploy de novo.

### 4.3 Uma única versão do endereço (SEO)

Endereço oficial: `https://www.listaoferta.com.br` (`site` em `apps/web/astro.config.mjs`).
O domínio sem `www` redireciona com 301 para o `www`, mantendo caminho e query, em `apps/web/src/middleware.ts`.
Não é preciso criar uma Redirect Rule no painel.

### 4.4 SSL e segurança

Domínio → **SSL/TLS**:
- Modo **Full (strict)**
- **Edge Certificates → Always Use HTTPS**: ligado
- **HSTS**: ligue só depois de tudo funcionando em HTTPS

---

## 5. Variáveis e segredos do site

Depois de criar o Supabase (seção 7):

**listaoferta-web → Settings → Variables and Secrets → Add**

| Nome | Tipo | Valor |
|---|---|---|
| `SUPABASE_URL` | Text | `https://<ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Secret | chave `anon` / publishable do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | chave `service_role` (só grava cliques no `/go`) |

O `wrangler.jsonc` tem `keep_vars: true`, então os deploys não apagam o que está no painel.

> **Atenção:**
> - Use a seção **Variables and Secrets** do Worker, não as *Build variables* (essas só existem durante o build).
> - Pela linha de comando, rode `npx wrangler secret put NOME --name listaoferta-web` e **cole** o valor quando ele for pedido.
> - **Não** canalize o valor com `|` no PowerShell, porque isso adiciona bytes invisíveis (BOM) e a chave passa a ser recusada.
>   O site remove o BOM ao ler as chaves, mas o worker de coleta e outros clientes não.
> - Para conferir quais chaves estão no Worker: `npx wrangler secret list --name listaoferta-web`.

---

## 6. Worker de coleta (`listaoferta-ingest`)

> Usa **Queues**, que exigem o plano **Workers Paid** (US$ 5/mês):
> Painel → **Workers & Pages → Plans**.

```bash
cd apps/ingest
npx wrangler queues create listaoferta-ingest
npx wrangler queues create listaoferta-ingest-dlq
npx wrangler deploy
```

Segredos (painel → **listaoferta-ingest → Settings → Variables and Secrets**, ou `npx wrangler secret put NOME`):

| Nome | Tipo |
|---|---|
| `SUPABASE_URL`, `MEILI_HOST`, `LOMADEE_CHANNEL` | Text |
| `SUPABASE_SERVICE_ROLE_KEY`, `MEILI_ADMIN_KEY`, `LOMADEE_API_KEY`, `ADMIN_TOKEN` | Secret |

Deploy automático pelo GitHub: repita a seção 3 para o worker **listaoferta-ingest** com:

| Campo | Valor |
|---|---|
| Build command | `pnpm install --frozen-lockfile` |
| Deploy command | `pnpm --filter @listaoferta/ingest exec wrangler deploy` |
| Build watch paths | `apps/ingest/*`, `packages/*` (para não redeployar a cada mudança no site) |

Primeira carga (troque a URL pela do seu worker e `$ADMIN_TOKEN` pelo token):

```bash
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://listaoferta-ingest.<conta>.workers.dev/run?task=setup-index"
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" "https://listaoferta-ingest.<conta>.workers.dev/run?task=full"
```

Logs em tempo real: `npx wrangler tail listaoferta-ingest`.

---

## 7. Supabase

1. https://supabase.com → **New project** → região **South America (São Paulo)**.
2. **Project Settings → API**: copie a URL, a chave `anon` e a `service_role`.
3. Aplicar o schema:

```bash
cd packages/db
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push
pnpm types          # gera os tipos TypeScript a partir do banco
```

---

## 8. Busca

A busca roda no **Postgres do Supabase** (migration `20261128020000_postgres_search.sql`):
funções `search_products` e `suggest_products`, sinônimos editáveis na tabela `search_synonyms`.
Não há serviço extra nem custo.

**Meilisearch (futuro, opcional):** quando o tráfego justificar, suba o Meilisearch (de preferência numa VPS
no Brasil), reimplemente `apps/web/src/lib/search.ts` com os mesmos tipos de retorno e configure
`MEILI_HOST`/`MEILI_ADMIN_KEY` no ingest. A reindexação para o Meilisearch já existe em `apps/ingest/src/indexer.ts`
e só é executada quando essas variáveis estão definidas.

---

## 9. Checklist final

- [ ] `https://www.listaoferta.com.br` abre com cadeado (HTTPS)
- [ ] `https://listaoferta.com.br` redireciona para o `www`
- [ ] Push na `main` dispara deploy (ver **Deployments**)
- [ ] Busca retorna produtos depois da primeira carga
- [ ] `/go/...` redireciona para a loja e grava em `clicks` no Supabase
- [ ] Google Search Console: adicionar o domínio (verificação por DNS na Cloudflare)
