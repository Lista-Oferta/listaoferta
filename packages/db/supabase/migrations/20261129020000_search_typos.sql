-- =========================================================
-- Correção de erro de digitação via dicionário de palavras do catálogo
-- (o trigrama sobre todos os títulos estourava o tempo limite: "teniss").
-- search_words é reconstruída no refresh_home_cache (a cada 30 min).
-- =========================================================

create table if not exists public.search_words (
  word text primary key,
  ndoc int not null
);
create index if not exists search_words_trgm on public.search_words using gin (word gin_trgm_ops);
alter table public.search_words enable row level security;
drop policy if exists "public read" on public.search_words;
create policy "public read" on public.search_words for select using (true);

create or replace function public.rebuild_search_words() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
begin
  delete from public.search_words;
  insert into public.search_words (word, ndoc)
  select word, ndoc
  from ts_stat('select search_vector from public.products where offer_count > 0')
  where length(word) between 3 and 30 and ndoc >= 2 and word !~ '^[0-9]+$';
end $$;
revoke execute on function public.rebuild_search_words() from public, anon, authenticated;

-- Troca cada palavra do termo pela palavra mais parecida e frequente do catálogo
create or replace function public.correct_query(p_nq text) returns text
language sql stable
set search_path = public, extensions
as $$
  select nullif(string_agg(coalesce(
           (select sw.word from public.search_words sw
            where length(w) >= 3 and sw.word % w
            order by similarity(sw.word, w) desc, sw.ndoc desc
            limit 1), w), ' ' order by i), '')
  from unnest(regexp_split_to_array(p_nq, '[^a-z0-9]+')) with ordinality t(w, i)
  where w <> ''
$$;
grant execute on function public.correct_query(text) to anon, authenticated, service_role;

create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
declare c record;
begin
  update public.categories cat set product_count = coalesce(s.n, 0)
  from (
    select c2.id, count(p.id)::int as n
    from public.categories c2
    left join public.products p on p.category_id = c2.id and p.offer_count > 0
    group by c2.id
  ) s
  where s.id = cat.id;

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

  perform public.rebuild_search_words();
end $$;
revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;

-- Autocomplete com a mesma correção
create or replace function public.suggest_products(p_q text, p_limit int default 6) returns jsonb
language plpgsql
set search_path = public, extensions
as $$
declare
  tsq tsquery := public.build_search_query(p_q);
  nq  text    := public.norm(p_q);
  lim int     := least(greatest(coalesce(p_limit, 6), 1), 10);
  fix text;
  res jsonb;
begin
  if tsq is null then
    return '[]'::jsonb;
  end if;
  if length(nq) >= 3 and not exists (select 1 from public.products where offer_count > 0 and search_vector @@ tsq) then
    fix := public.correct_query(nq);
    if fix is not null and fix <> nq then
      tsq := public.build_search_query(fix);
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'slug', x.slug, 'title', x.title, 'minPrice', x.min_price,
           'imageUrl', x.image_url, 'offerCount', x.offer_count
         )) order by x.score desc, x.offer_count desc), '[]'::jsonb)
  into res
  from (
    select slug, title, min_price, image_url, offer_count, ts_rank(search_vector, tsq) as score
    from public.products
    where offer_count > 0 and search_vector @@ tsq
    order by score desc, offer_count desc
    limit lim
  ) x;
  return res;
end $$;
grant execute on function public.suggest_products(text, int) to anon, authenticated, service_role;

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

  return jsonb_build_object('total', coalesce(total, 0), 'hits', hits, 'facets', facets)
         || case when corrected is not null and corrected = nq then jsonb_build_object('corrected', corrected) else '{}'::jsonb end;
end $$;

grant execute on function public.search_products(text, text[], text[], text[], numeric, numeric, text, int, int) to anon, authenticated, service_role;


select public.refresh_home_cache();
