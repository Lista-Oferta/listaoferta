-- =========================================================
-- P4 — Aplica a deduplicação no catálogo atual.
--   1. calcula o grupo de cada produto; o que fica = mais ofertas (desempate: menor id)
--   2. slugs dos que saem → product_redirects (301)
--   3. ofertas passam para o produto que fica
--   4. atributos unidos (tamanhos/cores viram lista); título sem o tamanho em moda/calçados
--   5. apaga os duplicados, grava group_key em todos e recalcula preço/lojas/desconto
-- Índices pesados saem durante a operação (mesmo padrão da reclassificação em massa).
-- =========================================================
set statement_timeout = 0;

create temp table pk on commit drop as
select p.id, p.slug, p.offer_count, p.title, p.attrs, rc.slug as root,
       public.product_group_key(p.title, rc.slug, p.store_names[1]) as gkey
from public.products p
left join public.categories rc on rc.id = p.root_category_id;

create temp table canon on commit drop as
select gkey, (array_agg(id order by offer_count desc, id))[1] as cid, count(*) as n
from pk group by gkey;

create temp table dups on commit drop as
select pk.id as dup, pk.slug, c.cid
from pk join canon c using (gkey)
where pk.id <> c.cid;
create index on dups (dup);

-- Atributos unidos por grupo
create temp table gattrs on commit drop as
select c.cid,
       coalesce(jsonb_object_agg(z.k, case when cardinality(z.v) = 1 then to_jsonb(z.v[1]) else to_jsonb(z.v) end), '{}'::jsonb) as attrs
from canon c
join lateral (
  select a.key as k, array_agg(distinct a.value order by a.value) as v
  from pk m, public.attr_pairs(m.attrs) a
  where m.gkey = c.gkey and a.value is not null
  group by a.key
) z on true
where c.n > 1
group by c.cid;

-- 2. Redirecionamentos
insert into public.product_redirects (slug, product_id)
select slug, cid from dups
on conflict (slug) do update set product_id = excluded.product_id;
update public.product_redirects r set product_id = d.cid from dups d where r.product_id = d.dup;

-- 3. Ofertas
alter table public.offers disable trigger offers_product_stats;
update public.offers o set product_id = d.cid from dups d where o.product_id = d.dup;
alter table public.offers enable trigger offers_product_stats;

-- 4/5. Produtos (índices pesados fora)
drop index if exists public.products_search_vector_idx;
drop index if exists public.products_store_names_idx;
drop index if exists public.products_attrs_idx;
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

alter table public.products disable trigger products_touch;
alter table public.products disable trigger products_zz_attrs;

delete from public.products p using dups d where p.id = d.dup;

update public.products p
set group_key = pk.gkey,
    attrs = coalesce(g.attrs, p.attrs),
    title = case
      when c.n > 1 and pk.root in ('moda', 'calcados') then
        coalesce(nullif(btrim(regexp_replace(p.title,
          '(([[:space:]]+|[[:space:]]*[-–(][[:space:]]*)(tam(anho)?[[:space:]]*)?(pp|p|m|g|gg|xg|xgg|eg|egg|g[1-5]|rn|u|[0-9]{1,2}(/[0-9]{1,2})?)\)?)+([[:space:]]+-[[:space:]]+[^-]{1,25})?[[:space:]]*$',
          '', 'i')), ''), p.title)
      else p.title end
from pk
join canon c using (gkey)
left join gattrs g on g.cid = c.cid
where pk.id = p.id;

alter table public.products enable trigger products_touch;
alter table public.products enable trigger products_zz_attrs;

-- Preço mínimo/máximo, lojas e desconto dos produtos que receberam ofertas
select public.refresh_product_stats(cid) from (select distinct cid from dups) x;

create index if not exists products_group_key_idx    on public.products (group_key);
create index products_search_vector_idx  on public.products using gin (search_vector);
create index products_store_names_idx    on public.products using gin (store_names);
create index products_attrs_idx          on public.products using gin (attrs jsonb_path_ops);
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

analyze public.products;
analyze public.offers;
