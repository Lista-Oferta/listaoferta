-- Tabela temporária para reclassificação em massa: o script envia (produto, categoria) calculados
-- com o classificador JS (idêntico ao do banco) e uma migração aplica tudo de uma vez.
create table if not exists public.category_staging (
  product_id  uuid primary key,
  category_id bigint
);
alter table public.category_staging enable row level security;
