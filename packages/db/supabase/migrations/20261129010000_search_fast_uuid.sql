-- Correção: products.id é uuid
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
  use_trgm   boolean := false;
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
      select slug into one_slug from public.categories where id = cat_ids[1];
    end if;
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
        case when one_slug is not null then format('and p.category_id = %s', cat_ids[1]) else '' end,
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

    if tsq is not null then
      use_trgm := length(nq) >= 3 and not exists (
        select 1 from public.products p where p.offer_count > 0 and p.search_vector @@ tsq);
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
      select p.id, p.store_names, b.name as brand, c.name as category,
             (not has_brand or p.brand_id = any(brand_ids))    as ok_brand,
             (not has_store or p.store_names && p_stores)      as ok_store,
             (not has_cat   or p.category_id = any(cat_ids))   as ok_cat
      from unnest(m_ids) u(id)
      join public.products p        on p.id = u.id
      left join public.brands b     on b.id = p.brand_id
      left join public.categories c on c.id = p.category_id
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

  return jsonb_build_object('total', coalesce(total, 0), 'hits', hits, 'facets', facets);
end $$;

grant execute on function public.search_products(text, text[], text[], text[], numeric, numeric, text, int, int) to anon, authenticated, service_role;

