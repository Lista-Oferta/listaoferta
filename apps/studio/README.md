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
   - **Com `OPENAI_API_KEY`:** a IA escreve, sempre com as mesmas regras (`worker/ai/copy.ts`).
   - **Sem a chave:** textos por regras (`shared/copy-rules.ts`).
   - O **preço sempre vem do produto**; a IA não inventa preço.
3. **Arte:** é montada por **modelos nossos** (`src/render/templates.tsx`), com a foto real do produto. O texto da arte é editável.
   - **Estilos:** Tecnológico, Moderno, Clássico e Minimalista, com a cor principal e a de destaque da marca.
   - **Formatos:** Feed 4:5 (1080×1350), Story (1080×1920, com as áreas seguras do Instagram) e Carrossel (capa, destaques e preço/cupom).
4. **Editor:** prévia ao vivo, edição de todos os textos, troca de estilo, cores e formato, **Baixar PNG** e **Aprovar**. Aprovar gera os PNGs e salva no Storage com URL pública.
5. **Automático** (Configurações):
   - cria N posts por dia no horário escolhido (cron de hora em hora);
   - os posts ficam em "Aguardando aprovação";
   - o "postar sozinho" só passa a valer com a conexão do Instagram.
6. **Fundo com IA** (opção 2, desligada): gera o cenário com `gpt-image-1`, sem texto; o produto e os textos continuam do modelo. Liga em Configurações; custa por imagem.

## Arquitetura (pronta para separar)

```
apps/studio/
  shared/      tipos, estilos e formatos, regras de texto (usados pelo painel e pela API)
  src/         painel React (Vite) + render no navegador (Satori → SVG → canvas → PNG)
  worker/      API (Cloudflare Worker): marca, posts, proxy de imagem, cron do automático
    sources/   fontes de produto: hoje "listaoferta" (API pública /api/feed/* do site)
    ai/        textos (OpenAI chat) e fundo (OpenAI images)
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
| `OPENAI_API_KEY` | opcional: textos com IA (e fundo, se ligado) |
| `OPENAI_MODEL` | opcional, padrão `gpt-4o-mini` |
| `OPENAI_IMAGE_MODEL` | opcional, padrão `gpt-image-1` |

Para guardar um segredo (Git Bash, sem colar no chat):

```bash
printf '%s' 'VALOR' | npx wrangler secret put NOME
```

## Próximas fases

- **Instagram:** publicação pela API oficial da Meta.
  - **Pré-requisitos:** conta Business ou Criador ligada a uma Página do Facebook, um app na Meta com `instagram_content_publish` e um token de longa duração.
  - **Fluxo:** um container de mídia com a URL pública do PNG, depois a publicação; no carrossel, um container por imagem.
  - **"Postar sozinho":** com o automático ligado, o post já vai aprovado e é publicado (render pelo `scripts/render-node.tsx` num GitHub Action).
- **Agendamento:** escolher dia e hora de cada post.
