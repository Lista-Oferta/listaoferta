# Blog do ListaOferta: plano

## Decisão: blog dentro do Astro, em `/blog`, e não WordPress

| | Dentro do Astro (recomendado) | WordPress à parte |
|---|---|---|
| **SEO** | Mesmo domínio e pasta (`www.listaoferta.com.br/blog/...`): toda a autoridade fica no site principal | Num subdomínio (`blog.`), a autoridade se divide. Em `/blog`, precisa de proxy reverso no Worker |
| **Conversão** | O post mostra **preço ao vivo**, cupons e "avise-me quando baixar" com os componentes que já existem | Só links ou widgets copiados; preço desatualizado |
| **Custo** | Zero: o mesmo Worker e o mesmo deploy | Hospedagem PHP e MySQL (R$ 20–60 por mês), backups |
| **Segurança** | Sem painel exposto e sem plugins | Alvo número 1 de ataques; atualizações de plugins e tema |
| **Velocidade** | HTML estático no cache de borda | Depende da hospedagem e do cache |
| **Design** | Mesmo visual, header e busca | Tema separado para manter igual |
| **Edição** | Markdown, ou painel visual (ver abaixo) | Editor do WordPress (o mais conhecido) |

O único ponto forte do WordPress é o editor. Esse ponto se resolve com um painel de edição leve para o Astro.

## Como fica

### 1. Conteúdo

- **Onde:** `apps/web/src/content/blog/*.mdx`, numa coleção de conteúdo do Astro com esquema validado.
- **Campos de cada post:**
  - `title`, `description`, `date`, `updated`;
  - `category`: guias, comparativos, cupons ou datas;
  - `cover`, `author`, `tags`;
  - `relatedCategory`: slug de uma categoria nossa.
- **Componentes dentro do texto (MDX):**
  - `<Produto slug="..."/>` mostra o card com o menor preço ao vivo.
  - `<Ofertas categoria="smartphones" ate={1500} limite={6}/>` mostra uma lista ao vivo, a partir do `home_cache`.
  - `<CuponsDaLoja loja="netshoes"/>` mostra os cupons ativos.
  - `<Tabela>` serve para comparativos.

### 2. Páginas

- `/blog` é a lista de posts.
- `/blog/{slug}` é o post.
- `/blog/categoria/{categoria}` é a lista de uma categoria do blog.
- Também entram:
  - um `sitemap-blog.xml`, listado no `sitemap.xml`;
  - um RSS em `/blog/rss.xml`;
  - JSON-LD `Article` + `BreadcrumbList`, com autor e datas.
- `blog` já está em `reserved.json`.

### 3. Painel de edição (opcional)

- **Ferramentas:** Keystatic ou Sveltia CMS. Ambos gravam o post como arquivo no GitHub, e o deploy publica.
- Não precisa de banco nem servidor.
- Quem escreve usa um editor visual em `/keystatic` (com login do GitHub) e não mexe em código.

## Estratégia de conteúdo (o que dá tráfego e venda)

1. **Guias de compra com preço ao vivo**, a maior conversão:
   - "Melhor celular até R$ 1.500 em 2026";
   - "Air fryer: qual comprar";
   - "Notebook para estudar".
   - Cada post liga para a categoria e os produtos e mostra os preços do dia.
2. **Cupons por loja:** "Cupom Netshoes: como usar e quais funcionam". Liga para a `/loja/netshoes`, que é atualizada sozinha.
3. **Datas:**
   - Black Friday, Dia das Mães, Dia dos Pais, Natal, volta às aulas.
   - Publicar 30 a 45 dias antes.
   - Manter a mesma URL todo ano: `/blog/black-friday` em vez de `/blog/black-friday-2026`.
4. **Comparativos:** "iPhone 16 vs Galaxy S25" com tabela de especificações (os atributos que já extraímos) e os preços.
5. **De onde tirar os temas:**
   - `home_cache['search:misses']`: o que procuram e não acham.
   - "Buscas em alta".
   - Pesquisa de palavras-chave (Semrush).

**Ritmo:** de 2 a 4 posts por semana nos primeiros 3 meses. Atualize os guias a cada trimestre; o campo `updated` aparece no Google.

## Etapas de implementação (2 a 3 dias)

1. Criar a coleção `blog` e as páginas `/blog` e `/blog/[slug]`, com o layout de leitura (tipografia, sumário e tempo de leitura).
2. Criar os componentes MDX: `Produto`, `Ofertas` e `CuponsDaLoja`.
3. Fazer o sitemap, o RSS, o JSON-LD e os links do blog no rodapé e no menu.
4. Escrever 3 posts iniciais, de modelo: um guia, um de cupom de loja e um de data.
5. Opcional: instalar o painel Keystatic.
