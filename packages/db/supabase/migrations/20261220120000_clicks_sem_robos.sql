-- Cliques de robô fora do ranking (20/12/2026): robôs com user-agent de navegador (dos EUA, Singapura...,
-- sem página de origem) chegavam a 12 mil cliques por dia e distorciam "os que mais saem" (limite por loja,
-- seleção de SEO, curadoria). Clique real = veio de uma página do site (source_path) ou do Brasil.
-- O /go/ já só grava os reais (apps/web/src/pages/go/[kind]/[id].ts). Aqui os antigos saem de public.clicks,
-- guardados em public.clicks_bots (sem leitura pública) para conferir ou desfazer:
--   insert into public.clicks overriding system value select * from public.clicks_bots;
-- clicks_bots pode ser apagada depois de conferida (drop table public.clicks_bots).

create table if not exists public.clicks_bots (like public.clicks);
alter table public.clicks_bots enable row level security;

with moved as (
  delete from public.clicks
  where source_path is null and coalesce(country, '') <> 'BR'
  returning *
)
insert into public.clicks_bots select * from moved;
