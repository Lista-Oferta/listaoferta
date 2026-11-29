-- =========================================================
-- P1 — leitura com categorias em dois níveis:
--   - contagem da principal = soma das subcategorias (root_category_id)
--   - vitrine e facetas pré-calculadas para principais e subcategorias
--   - busca: filtrar por uma principal inclui as subcategorias; faceta "Categoria" mostra principais
-- =========================================================

set statement_timeout = '900s';

-- Preenche a principal dos produtos existentes (o gatilho cuida dos próximos)
update public.products p set root_category_id = coalesce(c.parent_id, c.id)
from public.categories c
where c.id = p.category_id and p.root_category_id is distinct from coalesce(c.parent_id, c.id);

drop function if exists public.category_counts();
create function public.category_counts() returns table (
  id bigint, parent_id bigint, slug text, path text, name text, image_url text, description text, sort_order int, products bigint
)
language sql stable
set search_path = public, extensions
as $$
  select c.id, c.parent_id, c.slug, c.path, c.name, coalesce(c.image_url, p.image_url), c.description, c.sort_order,
         c.product_count::bigint
  from public.categories c
  left join public.categories p on p.id = c.parent_id
  order by c.sort_order
$$;
grant execute on function public.category_counts() to anon, authenticated, service_role;

-- Vitrine: principal ou subcategoria; no geral, no máximo 2 por principal
create or replace function public.compute_featured(p_category_slug text default null, p_limit int default 24)
returns jsonb
language sql stable
set search_path = public, extensions
as $$
  with base as (
    select distinct on (p.root_category_id, left(public.norm(p.title), 28))
           p.*, rc.slug as cat_slug, rc.name as cat_name
    from public.products p
    join public.categories rc on rc.id = p.root_category_id
    left join public.categories c on c.id = p.category_id
    where p.offer_count > 0
      and p.image_url is not null and p.image_url <> ''
      and p.discount_pct between 10 and 85
      and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|drageas?|generico|bula|ampola|pomada|xarope|colirio|vitamina|suplemento vitaminico|solucao oral|suspensao oral)\M'
      and public.norm(p.title) !~ '[0-9] ?(mg|mcg|cps|caps|ui)\M'
      and (p_category_slug is null or rc.slug = p_category_slug or c.slug = p_category_slug)
    order by p.root_category_id, left(public.norm(p.title), 28), p.discount_pct desc, p.offer_count desc
  ),
  candidates as (
    select b.*, row_number() over (partition by b.root_category_id order by b.discount_pct desc, b.offer_count desc, b.updated_at desc) as rn
    from base b
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', x.id, 'slug', x.slug, 'title', x.title, 'category', x.cat_name,
           'stores', to_jsonb(x.store_names), 'minPrice', x.min_price, 'maxPrice', x.max_price,
           'offerCount', x.offer_count, 'discountPct', x.discount_pct, 'imageUrl', x.image_url
         )) order by x.ord), '[]'::jsonb)
  from (
    select *, row_number() over (order by rn, discount_pct desc, offer_count desc) as ord
    from candidates
    where p_category_slug is not null or rn <= 2
    order by rn, discount_pct desc, offer_count desc
    limit least(greatest(coalesce(p_limit, 24), 1), 48)
  ) x
$$;
revoke execute on function public.compute_featured(text, int) from public, anon, authenticated;

-- Facetas pré-calculadas; "category" = principais (na página da principal, as subcategorias aparecem em chips)
create or replace function public.compute_facets(p_category_slug text default null) returns jsonb
language sql stable
set search_path = public, extensions
as $$
  with f as (
    select p.store_names, b.name as brand, rc.name as category
    from public.products p
    left join public.brands b      on b.id = p.brand_id
    left join public.categories rc on rc.id = p.root_category_id
    left join public.categories c  on c.id = p.category_id
    where p.offer_count > 0
      and (p_category_slug is null or rc.slug = p_category_slug or c.slug = p_category_slug)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'brand', coalesce((select jsonb_object_agg(x.k, x.n) from (
        select brand as k, count(*) as n from f where brand is not null
        group by brand order by count(*) desc limit 50) x), '{}'::jsonb),
    'stores', coalesce((select jsonb_object_agg(x.k, x.n) from (
        select s as k, count(*) as n from f, unnest(f.store_names) as s
        group by s order by count(*) desc limit 50) x), '{}'::jsonb),
    'category', coalesce((select jsonb_object_agg(x.k, x.n) from (
        select category as k, count(*) as n from f where category is not null
        group by category order by count(*) desc limit 50) x), '{}'::jsonb)
  )
$$;
revoke execute on function public.compute_facets(text) from public, anon, authenticated;

create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '300s'
as $$
declare c record;
begin
  -- Contagens: subcategoria = produtos dela; principal = soma (root_category_id)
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
                           else coalesce((select n from own where own.id = cat.id), 0) end;

  insert into public.home_cache (key, data, updated_at)
  values ('featured:all',
          (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(public.compute_featured(null, 30)) e
           where e->>'category' is distinct from 'Farmácia e Saúde'),
          now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  insert into public.home_cache (key, data, updated_at)
  values ('facets:all', public.compute_facets(null), now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  for c in select slug from public.categories where product_count > 0 loop
    insert into public.home_cache (key, data, updated_at)
    values ('featured:' || c.slug, public.compute_featured(c.slug, 24), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();

    insert into public.home_cache (key, data, updated_at)
    values ('facets:' || c.slug, public.compute_facets(c.slug), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();
  end loop;

  -- Caches de categorias que ficaram vazias
  delete from public.home_cache h
  where (h.key like 'featured:%' or h.key like 'facets:%')
    and h.key not in ('featured:all', 'facets:all')
    and not exists (select 1 from public.categories c
                    where c.product_count > 0 and (h.key = 'featured:' || c.slug or h.key = 'facets:' || c.slug));

  perform public.rebuild_search_words();
end $$;
revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;

-- ---------- Busca principal ----------
create or replace function public.search_products(
  p_q           text    default '',
  p_brands      text[]  default '{}',
  p_stores      text[]  default '{}',
  p_categories  text[]  default '{}',
  p_min_price   numeric default null,
  p_max_price   numeric default null,
  p_sort        text    default 'relevancia',
  p_page        int     default 1,
  p_page_size   int     default 24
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
  has_brand  boolean := coalesce(cardinality(p_brands), 0) > 0;
  has_store  boolean := coalesce(cardinality(p_stores), 0) > 0;
  has_cat    boolean := coalesce(cardinality(p_categories), 0) > 0;
  brand_ids  bigint[];
  cat_ids    bigint[];
  one_slug   text;
  one_is_root boolean := false;
  use_trgm   boolean := false;
  corrected  text;
  match_sql  text;
  rank_sql   text;
  order_sql  text;
  filt_sql   text := '';
  ids        uuid[];
  m_ids      uuid[];
  capped     boolean;
  total      bigint;
  fc         jsonb;
  hits       jsonb;
  facets     jsonb;
begin
  if has_brand then brand_ids := array(select id from public.brands where name = any(p_brands)); end if;
  if has_cat then
    cat_ids := array(select id from public.categories where name = any(p_categories) or slug = any(p_categories));
    if cardinality(cat_ids) = 1 then
      select slug, parent_id is null into one_slug, one_is_root from public.categories where id = cat_ids[1];
    end if;
    -- principal inclui as subcategorias
    cat_ids := cat_ids || array(select id from public.categories where parent_id = any(cat_ids));
  end if;

  -- Ordenação (whitelist) usada pela navegação sem texto
  order_sql := case p_sort
    when 'menor-preco' then 'p.min_price, p.id'
    when 'maior-preco' then 'p.min_price desc, p.id desc'
    when 'desconto'    then 'p.discount_pct desc nulls last, p.id'
    when 'recentes'    then 'p.updated_at desc, p.id'
    else 'p.offer_count desc, p.id'
  end;

  -- ===== 1. Navegação simples: índice + cache =====
  if tsq is null and not has_brand and not has_store and p_min_price is null and p_max_price is null
     and (not has_cat or one_slug is not null) then
    select data into fc from public.home_cache where key = 'facets:' || coalesce(one_slug, 'all');
    if fc is not null then
      execute format(
        'select array(select p.id from public.products p where p.offer_count > 0 %s order by %s limit $1 offset $2)',
        case when one_slug is not null then format('and p.%s = %s', case when one_is_root then 'root_category_id' else 'category_id' end, cat_ids[1]) else '' end,
        order_sql)
      into ids using size, (page - 1) * size;

      total := (fc->>'total')::bigint;
      facets := jsonb_build_object(
        'brand',    coalesce(fc->'brand', '{}'::jsonb),
        'stores',   coalesce(fc->'stores', '{}'::jsonb),
        'category', coalesce((select data->'category' from public.home_cache where key = 'facets:all'), fc->'category', '{}'::jsonb));
    end if;
  end if;

  -- ===== 2. Texto e/ou filtros: candidatos limitados =====
  if ids is null then
    perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);

    -- Erro de digitação: nada encontrado -> troca cada palavra pela mais parecida do dicionário
    if tsq is not null and length(nq) >= 3 and not exists (
         select 1 from public.products p where p.offer_count > 0 and p.search_vector @@ tsq) then
      corrected := public.correct_query(nq);
      if corrected is not null and corrected <> nq then
        tsq := public.build_search_query(corrected);
        nq := corrected;
      end if;
    end if;

    match_sql := case
      when tsq is null then 'true'
      when use_trgm    then '$2 <% public.norm(p.title)'
      else 'p.search_vector @@ $1' end;
    rank_sql := case
      when tsq is null then order_sql
      when use_trgm    then 'word_similarity($2, public.norm(p.title)) desc, p.offer_count desc, p.id'
      else 'ts_rank(p.search_vector, $1) desc, p.offer_count desc, p.id' end;

    -- Candidatos: texto + preço (sem os filtros de faceta, para as facetas serem disjuntivas)
    execute format(
      'select array(select p.id from public.products p
        where p.offer_count > 0 and %s
          and ($3::numeric is null or p.min_price >= $3)
          and ($4::numeric is null or p.min_price <= $4)
        order by %s limit $5)', match_sql, rank_sql)
    into m_ids using tsq, nq, p_min_price, p_max_price, cap + 1;

    capped := cardinality(m_ids) > cap;

    if has_brand then filt_sql := filt_sql || ' and p.brand_id = any($6)'; end if;
    if has_store then filt_sql := filt_sql || ' and p.store_names && $7'; end if;
    if has_cat   then filt_sql := filt_sql || ' and p.category_id = any($8)'; end if;

    if capped then
      -- Total exato (contagem simples, sem pontuação)
      execute format(
        'select count(*) from public.products p
          where p.offer_count > 0 and %s
            and ($3::numeric is null or p.min_price >= $3)
            and ($4::numeric is null or p.min_price <= $4) %s', match_sql, filt_sql)
      into total using tsq, nq, p_min_price, p_max_price, cap, brand_ids, p_stores, cat_ids;

      -- Com filtros, os resultados vêm de uma busca que já aplica todos eles
      if filt_sql <> '' then
        execute format(
          'select array(select p.id from public.products p
            where p.offer_count > 0 and %s
              and ($3::numeric is null or p.min_price >= $3)
              and ($4::numeric is null or p.min_price <= $4) %s
            order by %s limit $5)', match_sql, filt_sql, rank_sql)
        into ids using tsq, nq, p_min_price, p_max_price, cap, brand_ids, p_stores, cat_ids;
      end if;
    end if;

    -- Facetas disjuntivas sobre os candidatos
    with f as (
      select p.id, p.store_names, b.name as brand, rc.name as category,
             (not has_brand or p.brand_id = any(brand_ids))    as ok_brand,
             (not has_store or p.store_names && p_stores)      as ok_store,
             (not has_cat   or p.category_id = any(cat_ids))   as ok_cat
      from unnest(m_ids) u(id)
      join public.products p        on p.id = u.id
      left join public.brands b      on b.id = p.brand_id
      left join public.categories rc on rc.id = p.root_category_id
    )
    select
      jsonb_build_object(
        'brand', coalesce((select jsonb_object_agg(x.k, x.n) from (
            select brand as k, count(*) as n from f where ok_store and ok_cat and brand is not null
            group by brand order by count(*) desc limit 50) x), '{}'::jsonb),
        'stores', coalesce((select jsonb_object_agg(x.k, x.n) from (
            select s as k, count(*) as n from f, unnest(f.store_names) as s where ok_brand and ok_cat
            group by s order by count(*) desc limit 50) x), '{}'::jsonb),
        'category', coalesce((select jsonb_object_agg(x.k, x.n) from (
            select category as k, count(*) as n from f where ok_brand and ok_store and category is not null
            group by category order by count(*) desc limit 50) x), '{}'::jsonb)),
      case when ids is null then array(select id from f where ok_brand and ok_store and ok_cat) else ids end,
      case when capped then total else (select count(*) from f where ok_brand and ok_store and ok_cat) end
    into facets, ids, total;

    -- Ordena e pagina o conjunto final (no máximo 4000 linhas)
    ids := array(
      select p.id
      from unnest(ids) u(id) join public.products p on p.id = u.id
      order by
        case when p_sort = 'menor-preco' then p.min_price end asc  nulls last,
        case when p_sort = 'maior-preco' then p.min_price end desc nulls last,
        case when p_sort = 'desconto'    then p.discount_pct end desc nulls last,
        case when p_sort = 'recentes'    then p.updated_at end desc nulls last,
        case when tsq is null then 0
             when use_trgm then word_similarity(nq, public.norm(p.title))
             else ts_rank(p.search_vector, tsq) + word_similarity(nq, public.norm(p.title)) end desc,
        p.offer_count desc, p.id
      limit size offset (page - 1) * size);
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', p.id, 'slug', p.slug, 'title', p.title,
           'brand', b.name, 'category', c.name, 'stores', to_jsonb(p.store_names),
           'minPrice', p.min_price, 'maxPrice', p.max_price, 'offerCount', p.offer_count,
           'discountPct', p.discount_pct, 'imageUrl', p.image_url,
           'updatedAt', extract(epoch from p.updated_at)::bigint
         )) order by u.n), '[]'::jsonb)
  into hits
  from unnest(ids) with ordinality u(id, n)
  join public.products p        on p.id = u.id
  left join public.brands b     on b.id = p.brand_id
  left join public.categories c on c.id = p.category_id;

  return jsonb_build_object('total', coalesce(total, 0), 'hits', hits, 'facets', facets)
         || case when corrected is not null and corrected = nq then jsonb_build_object('corrected', corrected) else '{}'::jsonb end;
end $$;

grant execute on function public.search_products(text, text[], text[], text[], numeric, numeric, text, int, int) to anon, authenticated, service_role;

