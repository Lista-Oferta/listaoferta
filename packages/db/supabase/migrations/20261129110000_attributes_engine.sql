-- =========================================================
-- P1 — Filtros por categoria (atributos extraídos do título) + filtros gerais
-- (faixas de preço, desconto mínimo, "só com cupom").
-- Regras em category_attributes (geradas de packages/db/taxonomy/attributes.mjs);
-- extração espelha packages/db/taxonomy/attrs.mjs.
-- =========================================================

alter table public.products add column if not exists attrs jsonb not null default '{}'::jsonb;

create table if not exists public.category_attributes (
  category_id bigint not null references public.categories(id) on delete cascade,
  position    int not null,
  key         text not null,
  label       text not null,
  options     jsonb not null,           -- [[valor exibido, regex], ...] — vale a primeira que casar
  primary key (category_id, key)
);
alter table public.category_attributes enable row level security;
drop policy if exists "public read" on public.category_attributes;
create policy "public read" on public.category_attributes for select using (true);

alter table public.category_staging add column if not exists attrs jsonb;

-- Extrai os atributos do título conforme as regras da categoria
create or replace function public.extract_attrs(p_title text, p_category_id bigint) returns jsonb
language plpgsql stable
set search_path = public, extensions
as $$
declare
  t   text := public.norm_key(p_title);
  a   record;
  o   record;
  res jsonb := '{}'::jsonb;
begin
  if p_category_id is null or t = '' then
    return res;
  end if;
  for a in select ca.key, ca.options from public.category_attributes ca where ca.category_id = p_category_id order by ca.position loop
    continue when res ? a.key;
    for o in select e.value as opt from jsonb_array_elements(a.options) with ordinality e(value, i) order by e.i loop
      if t ~ ('\m(' || (o.opt->>1) || ')\M') then
        res := res || jsonb_build_object(a.key, o.opt->>0);
        exit;
      end if;
    end loop;
  end loop;
  return res;
end $$;

-- Produto novo/alterado já sai com atributos (nome com "zz" para rodar depois dos gatilhos de categoria)
create or replace function public.products_attrs() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.attrs := public.extract_attrs(new.title, new.category_id);
  return new;
end $$;

drop trigger if exists products_zz_attrs on public.products;
create trigger products_zz_attrs
  before insert or update of title, category_id on public.products
  for each row execute function public.products_attrs();

-- ---------- Busca com filtros de atributo, desconto e cupom ----------
drop function if exists public.search_products(text, text[], text[], text[], numeric, numeric, text, int, int);

create or replace function public.search_products(
  p_q            text    default '',
  p_brands       text[]  default '{}',
  p_stores       text[]  default '{}',
  p_categories   text[]  default '{}',
  p_min_price    numeric default null,
  p_max_price    numeric default null,
  p_sort         text    default 'relevancia',
  p_page         int     default 1,
  p_page_size    int     default 24,
  p_attrs        jsonb   default '{}'::jsonb,   -- {"memoria_ram": ["16 GB","32 GB"], "cor": ["Preto"]}
  p_min_discount numeric default null,
  p_with_coupon  boolean default false
) returns jsonb
language plpgsql
set search_path = public, extensions
as $$
declare
  cap        constant int := 4000;
  tsq        tsquery := case when coalesce(trim(p_q), '') = '' then null else public.build_search_query(p_q) end;
  nq         text    := public.norm(coalesce(p_q, ''));
  size       int     := least(greatest(coalesce(p_page_size, 24), 1), 100);
  page       int     := least(greatest(coalesce(p_page, 1), 1), 500);
  attrs      jsonb   := coalesce(p_attrs, '{}'::jsonb);
  has_store  boolean := coalesce(cardinality(p_stores), 0) > 0;
  has_cat    boolean := coalesce(cardinality(p_categories), 0) > 0;
  has_disc   boolean := coalesce(p_min_discount, 0) > 0;
  has_coupon boolean := coalesce(p_with_coupon, false);
  has_attr   boolean;
  cat_ids    bigint[];
  one_slug   text;
  one_is_root boolean := false;
  coupon_stores text[];
  corrected  text;
  match_sql  text;
  rank_sql   text;
  order_sql  text;
  base_sql   text;
  filt_sql   text := '';
  k          text;
  ids        uuid[];
  m_ids      uuid[];
  capped     boolean := false;
  total      bigint;
  fc         jsonb;
  hits       jsonb;
  facets     jsonb;
begin
  -- "marca" agora é atributo
  if coalesce(cardinality(p_brands), 0) > 0 then
    attrs := attrs || jsonb_build_object('marca', to_jsonb(p_brands));
  end if;
  has_attr := attrs <> '{}'::jsonb;

  if has_cat then
    cat_ids := array(select id from public.categories where name = any(p_categories) or slug = any(p_categories));
    if cardinality(cat_ids) = 1 then
      select slug, parent_id is null into one_slug, one_is_root from public.categories where id = cat_ids[1];
    end if;
    cat_ids := cat_ids || array(select id from public.categories where parent_id = any(cat_ids));
  end if;

  coupon_stores := array(
    select distinct s.name from public.coupons c join public.stores s on s.id = c.store_id
    where c.is_active and (c.expires_at is null or c.expires_at > now()));

  order_sql := case p_sort
    when 'menor-preco' then 'p.min_price, p.id'
    when 'maior-preco' then 'p.min_price desc, p.id desc'
    when 'desconto'    then 'p.discount_pct desc nulls last, p.id'
    when 'recentes'    then 'p.updated_at desc, p.id'
    else 'p.offer_count desc, p.id'
  end;

  -- ===== 1. Navegação simples: índice + cache =====
  if tsq is null and not has_store and not has_attr and not has_disc and not has_coupon
     and p_min_price is null and p_max_price is null and (not has_cat or one_slug is not null) then
    select data into fc from public.home_cache where key = 'facets:' || coalesce(one_slug, 'all');
    if fc is not null then
      execute format(
        'select array(select p.id from public.products p where p.offer_count > 0 %s order by %s limit $1 offset $2)',
        case when one_slug is not null then format('and p.%s = %s', case when one_is_root then 'root_category_id' else 'category_id' end, cat_ids[1]) else '' end,
        order_sql)
      into ids using size, (page - 1) * size;
      total := (fc->>'total')::bigint;
      facets := (fc - 'total') || jsonb_build_object('category',
        coalesce((select data->'category' from public.home_cache where key = 'facets:all'), fc->'category', '{}'::jsonb));
    end if;
  end if;

  -- ===== 2. Texto e/ou filtros: candidatos limitados =====
  if ids is null then
    perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);

    if tsq is not null and length(nq) >= 3 and not exists (
         select 1 from public.products p where p.offer_count > 0 and p.search_vector @@ tsq) then
      corrected := public.correct_query(nq);
      if corrected is not null and corrected <> nq then
        tsq := public.build_search_query(corrected);
        nq := corrected;
      end if;
    end if;

    match_sql := case when tsq is null then 'true' else 'p.search_vector @@ $1' end;
    rank_sql  := case when tsq is null then order_sql else 'ts_rank(p.search_vector, $1) desc, p.offer_count desc, p.id' end;

    -- Base: texto + preço + categoria (os demais filtros entram nas facetas disjuntivas)
    base_sql := format('p.offer_count > 0 and %s and ($3::numeric is null or p.min_price >= $3) and ($4::numeric is null or p.min_price <= $4)%s',
                       match_sql, case when has_cat then ' and p.category_id = any($8)' else '' end);

    if has_store  then filt_sql := filt_sql || ' and p.store_names && $7'; end if;
    if has_disc   then filt_sql := filt_sql || ' and p.discount_pct >= $9'; end if;
    if has_coupon then filt_sql := filt_sql || ' and p.store_names && $10'; end if;
    for k in select key from jsonb_object_keys(attrs) as key loop
      filt_sql := filt_sql || format(' and (p.attrs->>%L) = any(array(select jsonb_array_elements_text($6->%L)))', k, k);
    end loop;

    execute format('select array(select p.id from public.products p where %s order by %s limit $5)', base_sql, rank_sql)
    into m_ids using tsq, nq, p_min_price, p_max_price, cap + 1, attrs, p_stores, cat_ids, p_min_discount, coupon_stores;
    capped := cardinality(m_ids) > cap;

    if capped then
      execute format('select count(*) from public.products p where %s%s', base_sql, filt_sql)
      into total using tsq, nq, p_min_price, p_max_price, cap, attrs, p_stores, cat_ids, p_min_discount, coupon_stores;
      if filt_sql <> '' then
        execute format('select array(select p.id from public.products p where %s%s order by %s limit $5)', base_sql, filt_sql, rank_sql)
        into ids using tsq, nq, p_min_price, p_max_price, cap, attrs, p_stores, cat_ids, p_min_discount, coupon_stores;
      end if;
    end if;

    with f as (
      select p.id, p.store_names, p.attrs, p.min_price, p.discount_pct, rc.name as category,
             (not has_store  or p.store_names && p_stores)      as ok_store,
             (not has_disc   or p.discount_pct >= p_min_discount) as ok_disc,
             (not has_coupon or p.store_names && coupon_stores)  as ok_coupon,
             array(select e.key from jsonb_each(attrs) e
                   where (p.attrs->>e.key) is null
                      or not ((p.attrs->>e.key) = any(array(select jsonb_array_elements_text(e.value))))) as fail
      from unnest(m_ids) u(id)
      join public.products p         on p.id = u.id
      left join public.categories rc on rc.id = p.root_category_id
    ),
    ok as (
      select f.*, (ok_store and ok_disc and ok_coupon and cardinality(fail) = 0) as ok_all from f
    )
    select
      jsonb_build_object(
        'stores', coalesce((select jsonb_object_agg(x.s, x.n) from (
            select s, count(*) as n from ok, unnest(ok.store_names) as s
            where ok_disc and ok_coupon and cardinality(fail) = 0
            group by s order by count(*) desc limit 50) x), '{}'::jsonb),
        'category', case when has_cat then '{}'::jsonb else coalesce((select jsonb_object_agg(x.c, x.n) from (
            select category as c, count(*) as n from ok where ok_all and category is not null
            group by category order by count(*) desc limit 50) x), '{}'::jsonb) end,
        'attrs', coalesce((select jsonb_object_agg(a.key, a.vals) from (
            select z.key, jsonb_object_agg(z.value, z.n) as vals from (
              select e.key, e.value, count(*) as n
              from ok, jsonb_each_text(ok.attrs) e
              where ok_store and ok_disc and ok_coupon and (cardinality(fail) = 0 or fail = array[e.key])
              group by e.key, e.value) z
            group by z.key) a), '{}'::jsonb),
        'discount', (select jsonb_build_object(
            '10', count(*) filter (where discount_pct >= 10), '20', count(*) filter (where discount_pct >= 20),
            '30', count(*) filter (where discount_pct >= 30), '50', count(*) filter (where discount_pct >= 50))
          from ok where ok_store and ok_coupon and cardinality(fail) = 0),
        'coupon', (select count(*) from ok where ok_store and ok_disc and cardinality(fail) = 0 and store_names && coupon_stores),
        'price', (select jsonb_build_object(
            'min', min(min_price), 'max', max(min_price),
            'p25', percentile_cont(0.25) within group (order by min_price),
            'p50', percentile_cont(0.50) within group (order by min_price),
            'p75', percentile_cont(0.75) within group (order by min_price))
          from ok where ok_all)),
      case when ids is null then array(select id from ok where ok_all) else ids end,
      case when capped then total else (select count(*) from ok where ok_all) end
    into facets, ids, total;

    ids := array(
      select p.id
      from unnest(ids) u(id) join public.products p on p.id = u.id
      order by
        case when p_sort = 'menor-preco' then p.min_price end asc  nulls last,
        case when p_sort = 'maior-preco' then p.min_price end desc nulls last,
        case when p_sort = 'desconto'    then p.discount_pct end desc nulls last,
        case when p_sort = 'recentes'    then p.updated_at end desc nulls last,
        case when tsq is null then 0
             else ts_rank(p.search_vector, tsq) + word_similarity(nq, public.norm(p.title)) end desc,
        p.offer_count desc, p.id
      limit size offset (page - 1) * size);
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', p.id, 'slug', p.slug, 'title', p.title,
           'brand', p.attrs->>'marca', 'category', c.name, 'stores', to_jsonb(p.store_names),
           'minPrice', p.min_price, 'maxPrice', p.max_price, 'offerCount', p.offer_count,
           'discountPct', p.discount_pct, 'imageUrl', p.image_url,
           'updatedAt', extract(epoch from p.updated_at)::bigint
         )) order by u.n), '[]'::jsonb)
  into hits
  from unnest(ids) with ordinality u(id, n)
  join public.products p        on p.id = u.id
  left join public.categories c on c.id = p.category_id;

  return jsonb_build_object('total', coalesce(total, 0), 'hits', hits, 'facets', coalesce(facets, '{}'::jsonb))
         || case when corrected is not null and corrected = nq then jsonb_build_object('corrected', corrected) else '{}'::jsonb end;
end $$;

grant execute on function public.search_products(text, text[], text[], text[], numeric, numeric, text, int, int, jsonb, numeric, boolean) to anon, authenticated, service_role;

-- ---------- Cache: facetas completas por categoria ----------
create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '600s'
as $$
declare
  coupon_stores text[] := array(
    select distinct s.name from public.coupons c join public.stores s on s.id = c.store_id
    where c.is_active and (c.expires_at is null or c.expires_at > now()));
begin
  -- 1. Contagens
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

  -- 2. Candidatos da vitrine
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

  -- 3a. Vitrine geral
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

  -- 3b. Vitrine por categoria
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

  -- 4. Facetas por categoria (k = categoria; principal = root; -1 = tudo) em uma varredura
  drop table if exists pg_temp.fb;
  create temp table fb on commit drop as
  select k, p.store_names, p.attrs, p.min_price, p.discount_pct
  from public.products p
  cross join lateral (values (p.category_id), (case when p.root_category_id is distinct from p.category_id then p.root_category_id end), (-1::bigint)) as kk(k)
  where p.offer_count > 0 and kk.k is not null;

  with st as (
    select k, jsonb_object_agg(s, n) as j from (
      select k, s, n, row_number() over (partition by k order by n desc) as r
      from (select k, s, count(*) as n from fb, unnest(fb.store_names) as s group by k, s) a
    ) z where r <= 50 group by k
  ),
  at as (
    select k, jsonb_object_agg(key, vals) as j from (
      select k, key, jsonb_object_agg(value, n) as vals
      from (select k, e.key, e.value, count(*) as n from fb, jsonb_each_text(fb.attrs) e where k <> -1 group by k, e.key, e.value) a
      group by k, key
    ) b group by k
  ),
  stats as (
    select k, count(*) as total,
           jsonb_build_object('10', count(*) filter (where discount_pct >= 10), '20', count(*) filter (where discount_pct >= 20),
                              '30', count(*) filter (where discount_pct >= 30), '50', count(*) filter (where discount_pct >= 50)) as discount,
           count(*) filter (where store_names && coupon_stores) as coupon,
           jsonb_build_object('min', min(min_price), 'max', max(min_price),
                              'p25', percentile_cont(0.25) within group (order by min_price),
                              'p50', percentile_cont(0.50) within group (order by min_price),
                              'p75', percentile_cont(0.75) within group (order by min_price)) as price
    from fb group by k
  ),
  cat_facet as (
    select jsonb_object_agg(c.name, c.product_count) as j
    from public.categories c where c.parent_id is null and c.product_count > 0
  ),
  keys as (
    select -1::bigint as k, 'all'::text as slug
    union all
    select c.id, c.slug from public.categories c where c.product_count > 0
  )
  insert into public.home_cache (key, data, updated_at)
  select 'facets:' || keys.slug,
         jsonb_build_object(
           'total', coalesce(stats.total, 0),
           'stores', coalesce(st.j, '{}'::jsonb),
           'attrs', coalesce(at.j, '{}'::jsonb),
           'discount', coalesce(stats.discount, '{}'::jsonb),
           'coupon', coalesce(stats.coupon, 0),
           'price', coalesce(stats.price, '{}'::jsonb),
           'category', coalesce((select j from cat_facet), '{}'::jsonb)),
         now()
  from keys
  left join st    on st.k = keys.k
  left join at    on at.k = keys.k
  left join stats on stats.k = keys.k
  on conflict (key) do update set data = excluded.data, updated_at = now();

  delete from public.home_cache h
  where (h.key like 'featured:%' or h.key like 'facets:%')
    and h.key not in ('featured:all', 'facets:all')
    and not exists (select 1 from public.categories cc
                    where cc.product_count > 0 and (h.key = 'featured:' || cc.slug or h.key = 'facets:' || cc.slug));

  perform public.rebuild_search_words();
end $$;
revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;
