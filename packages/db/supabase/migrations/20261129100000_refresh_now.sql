-- refresh_home_cache em uma passada: com ~110 categorias, recalcular vitrine e facetas categoria por
-- categoria varria o catálogo dezenas de vezes (passava de 10 min). Agora:
--   1. contagens (1 varredura)
--   2. candidatos da vitrine em tabela temporária (1 varredura com os filtros de medicamento)
--   3. vitrine por categoria a partir da temporária (pequena)
--   4. facetas de todas as categorias com GROUP BY (1 varredura)
create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '600s'
as $$
begin
  -- 1. Contagens: subcategoria = produtos dela; principal = soma (root_category_id)
  with own as (
    select category_id as id, count(*)::int as n from public.products
    where offer_count > 0 and category_id is not null group by category_id
  ),
  root as (
    select root_category_id as id, count(*)::int as n from public.products
    where offer_count > 0 and root_category_id is not null group by root_category_id
  )
  update public.categories cat
  set product_count = case when cat.parent_id is null
                           then coalesce((select n from root where root.id = cat.id), 0)
                           else coalesce((select n from own where own.id = cat.id), 0) end
  where cat.id is not null;

  -- 2. Candidatos da vitrine (um por "modelo": primeiros 28 caracteres do título)
  drop table if exists pg_temp.fc;
  create temp table fc on commit drop as
  select distinct on (p.root_category_id, left(public.norm(p.title), 28))
         p.id, p.slug, p.title, p.category_id, p.root_category_id, p.store_names, p.min_price, p.max_price,
         p.offer_count, p.discount_pct, p.image_url, p.updated_at
  from public.products p
  where p.offer_count > 0
    and p.root_category_id is not null
    and p.image_url is not null and p.image_url <> ''
    and p.discount_pct between 10 and 85
    and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|drageas?|generico|bula|ampola|pomada|xarope|colirio|vitamina|suplemento vitaminico|solucao oral|suspensao oral)\M'
    and public.norm(p.title) !~ '[0-9] ?(mg|mcg|cps|caps|ui)\M'
  order by p.root_category_id, left(public.norm(p.title), 28), p.discount_pct desc, p.offer_count desc;

  -- 3a. Vitrine geral: até 2 por principal, sem Farmácia e Saúde
  insert into public.home_cache (key, data, updated_at)
  select 'featured:all', coalesce(jsonb_agg(j order by ord), '[]'::jsonb), now()
  from (
    select jsonb_strip_nulls(jsonb_build_object(
             'id', x.id, 'slug', x.slug, 'title', x.title, 'category', rc.name,
             'stores', to_jsonb(x.store_names), 'minPrice', x.min_price, 'maxPrice', x.max_price,
             'offerCount', x.offer_count, 'discountPct', x.discount_pct, 'imageUrl', x.image_url)) as j,
           row_number() over (order by x.rn, x.discount_pct desc, x.offer_count desc) as ord
    from (
      select fc.*, row_number() over (partition by fc.root_category_id order by fc.discount_pct desc, fc.offer_count desc, fc.updated_at desc) as rn
      from fc
    ) x
    join public.categories rc on rc.id = x.root_category_id
    where x.rn <= 2 and rc.slug <> 'saude'
    order by x.rn, x.discount_pct desc, x.offer_count desc
    limit 30
  ) t
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- 3b. Vitrine por categoria (principal usa root; subcategoria usa category_id): 24 maiores descontos
  insert into public.home_cache (key, data, updated_at)
  select 'featured:' || c.slug, coalesce(v.data, '[]'::jsonb), now()
  from public.categories c
  cross join lateral (
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', y.id, 'slug', y.slug, 'title', y.title, 'category', c.name,
             'stores', to_jsonb(y.store_names), 'minPrice', y.min_price, 'maxPrice', y.max_price,
             'offerCount', y.offer_count, 'discountPct', y.discount_pct, 'imageUrl', y.image_url))
           order by y.discount_pct desc, y.offer_count desc) as data
    from (
      select * from fc
      where (c.parent_id is null and fc.root_category_id = c.id) or (c.parent_id is not null and fc.category_id = c.id)
      order by fc.discount_pct desc, fc.offer_count desc, fc.updated_at desc
      limit 24
    ) y
  ) v
  where c.product_count > 0
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- 4. Facetas (lojas e marcas) por categoria em uma varredura
  with base as (
    select p.category_id, p.root_category_id, p.store_names, b.name as brand
    from public.products p
    left join public.brands b on b.id = p.brand_id
    where p.offer_count > 0
  ),
  st as (
    select k, s, count(*) as n
    from (
      select category_id as k, unnest(store_names) as s from base where category_id is not null
      union all
      select root_category_id, unnest(store_names) from base where root_category_id is not null and root_category_id is distinct from category_id
      union all
      select -1, unnest(store_names) from base
    ) u
    group by k, s
  ),
  br as (
    select k, brand, count(*) as n
    from (
      select category_id as k, brand from base where category_id is not null and brand is not null
      union all
      select root_category_id, brand from base where root_category_id is not null and root_category_id is distinct from category_id and brand is not null
      union all
      select -1, brand from base where brand is not null
    ) u
    group by k, brand
  ),
  st_top as (
    select k, jsonb_object_agg(s, n) as j
    from (select k, s, n, row_number() over (partition by k order by n desc) as r from st) z
    where r <= 50 group by k
  ),
  br_top as (
    select k, jsonb_object_agg(brand, n) as j
    from (select k, brand, n, row_number() over (partition by k order by n desc) as r from br) z
    where r <= 50 group by k
  ),
  cat_facet as (
    select jsonb_object_agg(c.name, c.product_count) as j
    from public.categories c where c.parent_id is null and c.product_count > 0
  ),
  keys as (
    select -1::bigint as k, 'all'::text as slug, (select count(*) from base)::bigint as total
    union all
    select c.id, c.slug, c.product_count::bigint from public.categories c where c.product_count > 0
  )
  insert into public.home_cache (key, data, updated_at)
  select 'facets:' || keys.slug,
         jsonb_build_object(
           'total', keys.total,
           'brand', coalesce(br_top.j, '{}'::jsonb),
           'stores', coalesce(st_top.j, '{}'::jsonb),
           'category', coalesce((select j from cat_facet), '{}'::jsonb)),
         now()
  from keys
  left join st_top on st_top.k = keys.k
  left join br_top on br_top.k = keys.k
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- Caches de categorias que ficaram vazias
  delete from public.home_cache h
  where (h.key like 'featured:%' or h.key like 'facets:%')
    and h.key not in ('featured:all', 'facets:all')
    and not exists (select 1 from public.categories cc
                    where cc.product_count > 0 and (h.key = 'featured:' || cc.slug or h.key = 'facets:' || cc.slug));

  perform public.rebuild_search_words();
end $$;
revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;

set statement_timeout = 0;
select public.refresh_home_cache();
