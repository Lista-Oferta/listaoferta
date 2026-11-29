-- Aplica categorias + atributos em massa (public.category_staging, gerada por packages/db/taxonomy/stage.mjs).
-- Atualizar ~100 mil linhas uma a uma era lento demais no plano gratuito (cada linha mexe em ~20 índices);
-- aqui os índices secundários saem, a atualização roda de uma vez e os índices voltam.
set statement_timeout = 0;

-- Saem durante a atualização
drop index if exists public.products_search_vector_idx;
drop index if exists public.products_store_names_idx;
drop index if exists public.products_avail_offer_idx;
drop index if exists public.products_avail_price_idx;
drop index if exists public.products_avail_discount_idx;
drop index if exists public.products_avail_updated_idx;
drop index if exists public.products_cat_offer_idx;
drop index if exists public.products_cat_price_idx;
drop index if exists public.products_cat_discount_idx;
drop index if exists public.products_cat_updated_idx;
drop index if exists public.products_root_offer_idx;
drop index if exists public.products_root_price_idx;
drop index if exists public.products_root_discount_idx;
drop index if exists public.products_root_updated_idx;

-- Reclassificar não é "atualização" do produto (não mexe em updated_at)
alter table public.products disable trigger products_touch;
alter table public.products disable trigger products_zz_attrs;
drop index if exists public.products_attrs_idx;

update public.products p
set category_id = s.category_id,
    attrs = coalesce(s.attrs, '{}'::jsonb)
from public.category_staging s
where s.product_id = p.id
  and (p.category_id is distinct from s.category_id or p.attrs is distinct from coalesce(s.attrs, '{}'::jsonb));

alter table public.products enable trigger products_touch;
alter table public.products enable trigger products_zz_attrs;

truncate public.category_staging;

create index products_search_vector_idx  on public.products using gin (search_vector);
create index products_store_names_idx    on public.products using gin (store_names);
create index products_avail_offer_idx    on public.products (offer_count desc, id) where offer_count > 0;
create index products_avail_price_idx    on public.products (min_price, id) where offer_count > 0;
create index products_avail_discount_idx on public.products (discount_pct desc nulls last, id) where offer_count > 0;
create index products_avail_updated_idx  on public.products (updated_at desc, id) where offer_count > 0;
create index products_cat_offer_idx      on public.products (category_id, offer_count desc, id) where offer_count > 0;
create index products_cat_price_idx      on public.products (category_id, min_price, id) where offer_count > 0;
create index products_cat_discount_idx   on public.products (category_id, discount_pct desc nulls last, id) where offer_count > 0;
create index products_cat_updated_idx    on public.products (category_id, updated_at desc, id) where offer_count > 0;
create index products_root_offer_idx     on public.products (root_category_id, offer_count desc, id) where offer_count > 0;
create index products_root_price_idx     on public.products (root_category_id, min_price, id) where offer_count > 0;
create index products_root_discount_idx  on public.products (root_category_id, discount_pct desc nulls last, id) where offer_count > 0;
create index products_root_updated_idx   on public.products (root_category_id, updated_at desc, id) where offer_count > 0;

create index products_attrs_idx on public.products using gin (attrs jsonb_path_ops);

analyze public.products;
-- Depois: select public.refresh_home_cache(); (feito pelo script, fora da migração)
