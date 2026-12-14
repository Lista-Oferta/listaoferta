-- Conteúdo de SEO só dos produtos selecionados (products.seo_index, ~11 mil; ver docs/seo-produtos.md):
--   * ficha técnica completa puxada da loja (API VTEX / JSON-LD), em specs [{n, v}]
--   * texto próprio: nome limpo (opcional), resumo (meta description), texto "Sobre o produto",
--     destaques e perguntas frequentes. Escrito a partir dos fatos (ficha + preços), nunca copiado da loja.
-- store_desc guarda o texto da loja só como fonte para escrever; não aparece no site nem para o anon.
-- A página de produto lê tudo embutido na mesma consulta (products → product_content), sem chamada extra.

create table if not exists public.product_content (
  product_id   uuid primary key references public.products(id) on delete cascade,
  specs        jsonb,            -- [{"n": "Memória RAM", "v": "8 GB"}, ...]
  specs_source text,             -- vtex | jsonld | titulo
  specs_at     timestamptz,
  store_desc   text,             -- texto da loja (até 2.000 caracteres), só fonte; nunca exibido
  name         text,             -- nome limpo para H1/título (vazio = regra automática do site)
  summary      text,             -- até 160 caracteres, vira a meta description
  body         text,             -- "Sobre o produto" (parágrafos separados por linha em branco)
  highlights   jsonb,            -- ["...", "..."]
  faq          jsonb,            -- [{"q": "...", "a": "..."}]
  content_at   timestamptz,
  content_by   text              -- quem escreveu (ex.: claude-sessao, ia-diaria)
);

alter table public.product_content enable row level security;
create policy "public read" on public.product_content for select using (true);

-- anon lê só o que aparece no site (store_desc fica de fora)
revoke select on public.product_content from anon, authenticated;
grant select (product_id, specs, specs_source, name, summary, body, highlights, faq, content_at)
  on public.product_content to anon, authenticated;
