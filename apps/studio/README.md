# Studio: criador de posts com IA

Painel para criar posts de ofertas (Instagram) sempre no mesmo padrão visual.

- **Endereço:** https://listaoferta-studio.listaoferta-web.workers.dev (acesso com senha)
- **Senha:** `STUDIO_TOKEN`. Está em `apps/studio/.dev.vars`, fora do git; para trocar, use `wrangler secret put STUDIO_TOKEN`.

## Como funciona

1. **Produto:** cole o link de um produto do ListaOferta ou clique em **Escolher oferta**. O modo automático só pega produtos que atendem aos critérios:
   - desconto mínimo, que você define;
   - preço mínimo;
   - com foto;
   - não usado nos últimos 45 dias.
2. **Textos:** chamada, nome curto, selo, botão, 3 destaques, legenda e hashtags.
   - **Com IA:** fila de provedores, grátis primeiro (`worker/ai/providers.ts`, AI SDK da Vercel). Se um falhar ou a cota acabar, o próximo assume. Ver **IA de texto** abaixo.
   - **Sem nenhum provedor:** textos por regras (`shared/copy-rules.ts`).
   - O **preço sempre vem do produto**; a IA não inventa preço.
3. **Arte:** é montada por **modelos nossos** (`src/render/templates.tsx`), com a foto real do produto. O texto da arte é editável.
   - **Estilos:** Tecnológico, Moderno, Clássico e Minimalista, com a cor principal e a de destaque da marca.
   - **Formatos:** Feed 4:5 (1080×1350), Story (1080×1920, com as áreas seguras do Instagram) e Carrossel (capa, destaques e preço/cupom).
4. **Editor:** prévia ao vivo, edição de todos os textos, troca de estilo, cores e formato, **Baixar PNG** e **Aprovar**. Aprovar gera as artes em **JPEG** (o Instagram só aceita JPEG) e salva no Storage com URL pública.
5. **Publicar:** no editor, escolha Instagram e/ou Página do Facebook, **agora** ou **agendado** (o cron confere a cada 10 min). Grupo do Facebook: só atalho manual (a Meta removeu a API de grupos em 2024).
6. **Automático** (Configurações):
   - até **3 horários por dia** (Brasília), cada um com formato e chave **"Aprovar e publicar sozinho"** próprios;
   - escolhe primeiro dos **destaques da home** ("Até R$ 500" e KaBuM; `fonte=destaques`), depois por desconto;
   - **nunca comida nem medicamento** (filtrado na fonte: categoria e título);
   - só cria post se a **foto abrir** e se a **oferta ainda existir** no site e na loja (`shared/link-check.ts`); a mesma checagem roda **antes de publicar** (produto buscado de novo): link quebrado não é publicado;
   - o Worker cria o post no horário (texto com IA); o **GitHub Actions** (`.github/workflows/studio-auto.yml`, aos 20 min de cada hora) gera a arte com os mesmos modelos (`scripts/auto-render.tsx`) e, se o horário publicar sozinho, aprova e publica;
   - **Rodar agora (teste)** cria 1 post na hora, que sempre espera aprovação;
   - nunca publica o mesmo produto duas vezes na mesma rede em 7 dias.
7. **Fundo com IA:** desligado e escondido no painel (código mantido em `worker/ai/background.ts` para ativar no futuro).

## Arquitetura (pronta para separar)

```
apps/studio/
  shared/      tipos, estilos e formatos, regras de texto (usados pelo painel e pela API)
  src/         painel React (Vite) + render no navegador (Satori → SVG → canvas → PNG)
  worker/      API (Cloudflare Worker): marca, posts, proxy de imagem, cron do automático
    sources/   fontes de produto: hoje "listaoferta" (API pública /api/feed/* do site)
    ai/        textos (fila de provedores: Gemini, Workers AI, Groq, OpenRouter, OpenAI) e fundo (desligado)
    meta.ts    publicação no Instagram e na Página (Graph API)
  scripts/render-node.tsx   o mesmo render no Node (Satori + resvg): conferência e postagem automática
  db/schema.sql             tabelas studio_brands, studio_posts e o bucket "studio"
```

- **Ligação com o site:** só pela API de feed:
  - `GET /api/feed/produto/{slug}`
  - `GET /api/feed/ofertas?desconto_min=&preco_min=&limite=&excluir=`

  Nenhum import do `apps/web`.
- **Dados:** tabelas próprias com o prefixo `studio_`, mais o bucket `studio`. Cada post aponta para uma **marca** (`brand_id`), o que já deixa pronto para vários clientes no SaaS.
- **Nova fonte de produtos:** implemente `ProductSource` em `worker/sources/` (link de qualquer loja, planilha, catálogo próprio).

### Para separar em outro repositório

1. Copie a pasta `apps/studio` para o repositório novo. Ela não depende de outros pacotes do monorepo.
2. Crie um projeto no Supabase e rode `db/schema.sql`.
3. No `wrangler.jsonc`, troque o `SUPABASE_URL`. Depois rode `wrangler secret put` para `STUDIO_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY` e `OPENAI_API_KEY`.
4. Para o SaaS, ainda falta:
   - login de verdade, por usuário (Supabase Auth), no lugar da senha única;
   - várias marcas por conta;
   - cobrança.

## Comandos

```bash
pnpm --filter @listaoferta/studio build      # painel
pnpm --filter @listaoferta/studio deploy     # build + wrangler deploy
pnpm tsx scripts/render-node.tsx <postId> <pasta> tecnologico,moderno   # render no Node (conferência)
```

## Segredos

| Nome | Para quê |
|---|---|
| `STUDIO_TOKEN` | senha do painel |
| `SUPABASE_SERVICE_ROLE_KEY` | banco e Storage |
| `META_ACCESS_TOKEN` | token permanente do usuário do sistema da Meta (Instagram + Página) |
| `GEMINI_API_KEY` | opcional, grátis: textos com Gemini |
| `GROQ_API_KEY` | opcional, grátis: textos com Groq |
| `OPENROUTER_API_KEY` | opcional, grátis (modelos `:free`) |
| `OPENAI_API_KEY` | opcional, pago: textos (e o fundo com IA, hoje desligado) |

Modelos e ordem (variáveis no `wrangler.jsonc`, todas opcionais): `AI_PROVIDERS` (padrão `gemini,workersai,groq,openrouter,openai`), `GEMINI_MODEL`, `WORKERS_AI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL`, `OPENAI_MODEL`. Vários modelos separados por vírgula = tenta o próximo se o anterior sair do ar. O Workers AI não precisa de chave (binding `AI`).

Para guardar um segredo (Git Bash, sem colar no chat):

```bash
printf '%s' 'VALOR' | npx wrangler secret put NOME
```

## Conectar Instagram e Página do Facebook (uma vez)

Pré-requisitos: Instagram **profissional** (Empresa ou Criador) ligado à **Página** do Facebook, e os dois no Gerenciador de Negócios.

1. **App na Meta** (developers.facebook.com → app do tipo Empresa, ligado ao Gerenciador de Negócios):
   - casos de uso: gerenciar a Página e o Instagram (API do Instagram com login do Facebook);
   - permissões: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `business_management`.
   Para publicar só nas nossas contas, o app pode ficar em modo de desenvolvimento (sem análise da Meta).
2. **Usuário do sistema** (business.facebook.com → Configurações → Usuários → Usuários do sistema):
   - criar um usuário do sistema (Admin);
   - **Atribuir ativos:** a Página (controle total ou criar conteúdo), a conta do Instagram e o app;
   - **Gerar token:** escolher o app, validade **Nunca**, marcar as permissões acima.
3. **Guardar o token** (no seu terminal, sem colar no chat):
   ```bash
   cd apps/studio && npx wrangler secret put META_ACCESS_TOKEN
   ```
4. **Studio → Configurações → Instagram e Facebook → Conectar.** O Studio descobre a Página e o @ do Instagram pelo token.

## Próximas etapas

- Escolha dos produtos do automático com as regras da home (campeões de venda, foco em tecnologia/KaBuM).
