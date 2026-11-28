-- =========================================================
-- Busca no próprio Postgres (substitui o Meilisearch por enquanto)
--   - texto normalizado (minúsculas, sem acento) + tsvector 'simple' com prefixo
--   - tolerância a erro de digitação via pg_trgm (word_similarity)
--   - sinônimos editáveis em search_synonyms
--   - facetas disjuntivas (marca, loja, categoria), ordenação e paginação
-- Tudo exposto por RPC: search_products() e suggest_products().
-- =========================================================

-- unaccent "imutável" (necessário para índices). Detecta o schema onde a extensão foi instalada.
do $do$
declare s text;
begin
  select n.nspname into s
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'unaccent';

  execute format($f$
    create or replace function public.f_unaccent(text) returns text
    language sql immutable parallel safe strict
    as $b$ select %1$I.unaccent(%2$L::regdictionary, $1) $b$
  $f$, s, s || '.unaccent');
end
$do$;

create or replace function public.norm(t text) returns text
language sql immutable parallel safe
as $$ select lower(public.f_unaccent(coalesce(t, ''))) $$;

-- ---------- Colunas desnormalizadas para busca/facetas ----------

alter table public.products
  add column if not exists store_names   text[] not null default '{}',
  add column if not exists discount_pct  numeric(5,1),
  add column if not exists search_vector tsvector;

-- Mantém min/max/contagem + lojas + maior desconto (substitui a versão da migration inicial)
create or replace function public.refresh_product_stats(p_id uuid) returns void
language sql as $$
  update public.products p set
    min_price    = s.min_price,
    max_price    = s.max_price,
    offer_count  = s.cnt,
    store_names  = s.stores,
    discount_pct = s.disc
  from (
    select
      min(o.price) as min_price,
      max(o.price) as max_price,
      count(*)::int as cnt,
      coalesce(array_agg(distinct st.name) filter (where st.name is not null), '{}') as stores,
      max(case when o.list_price > o.price
               then round((1 - o.price / o.list_price) * 100, 1) end) as disc
    from public.offers o
    left join public.stores st on st.id = o.store_id
    where o.product_id = p_id and o.in_stock
  ) s
  where p.id = p_id;
$$;

-- Vetor de busca: título (A) > marca/modelo (B) > categoria (C) > atributos (D)
create or replace function public.products_search_vector() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.search_vector :=
       setweight(to_tsvector('simple', public.norm(new.title)), 'A')
    || setweight(to_tsvector('simple', public.norm((select b.name from public.brands b where b.id = new.brand_id))), 'B')
    || setweight(to_tsvector('simple', public.norm(new.model)), 'B')
    || setweight(to_tsvector('simple', public.norm((select c.name from public.categories c where c.id = new.category_id))), 'C')
    || setweight(to_tsvector('simple', public.norm((select string_agg(v, ' ') from jsonb_each_text(new.attributes) as a(k, v)))), 'D');
  return new;
end $$;

drop trigger if exists products_search_vector on public.products;
create trigger products_search_vector
  before insert or update of title, brand_id, category_id, model, attributes on public.products
  for each row execute function public.products_search_vector();

-- Backfill dos produtos existentes
update public.products set title = title;
select public.refresh_product_stats(id) from public.products;

-- ---------- Índices ----------

create index if not exists products_search_vector_idx on public.products using gin (search_vector);
create index if not exists products_title_norm_trgm  on public.products using gin (public.norm(title) gin_trgm_ops);
create index if not exists products_store_names_idx  on public.products using gin (store_names);
create index if not exists products_listing_idx      on public.products (min_price) where offer_count > 0;
drop index if exists public.products_title_trgm; -- substituído pelo índice normalizado

-- ---------- Sinônimos (termos normalizados: minúsculas, sem acento, uma palavra) ----------

create table if not exists public.search_synonyms (
  term     text primary key,
  synonyms text[] not null
);
alter table public.search_synonyms enable row level security;
drop policy if exists "public read" on public.search_synonyms;
create policy "public read" on public.search_synonyms for select using (true);

insert into public.search_synonyms (term, synonyms) values
  ('celular',      '{smartphone,telefone}'),
  ('smartphone',   '{celular}'),
  ('telefone',     '{celular}'),
  ('tv',           '{televisao,televisor}'),
  ('televisao',    '{tv,televisor}'),
  ('televisor',    '{tv,televisao}'),
  ('notebook',     '{laptop}'),
  ('laptop',       '{notebook}'),
  ('geladeira',    '{refrigerador}'),
  ('refrigerador', '{geladeira}'),
  ('fone',         '{headphone,headset}'),
  ('headphone',    '{fone}'),
  ('headset',      '{fone}')
on conflict (term) do update set synonyms = excluded.synonyms;

-- ---------- Montagem da consulta ----------

-- "celular samsung" → (celular:* | smartphone:* | telefone:*) & (samsung:*)
create or replace function public.build_search_query(p_q text) returns tsquery
language plpgsql stable
set search_path = public, extensions
as $$
declare
  w     text;
  alts  text[];
  parts text[] := '{}';
begin
  for w in select unnest(regexp_split_to_array(public.norm(p_q), '[^a-z0-9]+')) loop
    continue when w = '';
    alts := array[w] || coalesce((select s.synonyms from public.search_synonyms s where s.term = w), '{}');
    parts := parts || ('(' || (select string_agg(quote_literal(a) || ':*', ' | ') from unnest(alts) as a) || ')');
  end loop;
  if cardinality(parts) = 0 then
    return null;
  end if;
  return to_tsquery('simple', array_to_string(parts, ' & '));
end $$;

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
  tsq    tsquery := case when coalesce(trim(p_q), '') = '' then null else public.build_search_query(p_q) end;
  nq     text    := public.norm(p_q);
  size   int     := least(greatest(coalesce(p_page_size, 24), 1), 100);
  page   int     := least(greatest(coalesce(p_page, 1), 1), 500);
  result jsonb;
begin
  -- tolerância a erro de digitação (0..1; menor = mais tolerante)
  perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);

  with base as (
    select
      p.id, p.slug, p.title, p.image_url, p.min_price, p.max_price, p.offer_count,
      p.discount_pct, p.updated_at, p.store_names,
      b.name as brand,
      c.name as category,
      case when tsq is null then 0
           else ts_rank(p.search_vector, tsq) + word_similarity(nq, public.norm(p.title))
      end as score
    from public.products p
    left join public.brands b     on b.id = p.brand_id
    left join public.categories c on c.id = p.category_id
    where p.offer_count > 0
      and (tsq is null or p.search_vector @@ tsq or nq <% public.norm(p.title))
      and (p_min_price is null or p.min_price >= p_min_price)
      and (p_max_price is null or p.min_price <= p_max_price)
  ),
  f as (
    select base.*,
      (coalesce(cardinality(p_brands), 0) = 0     or brand = any(p_brands))       as ok_brand,
      (coalesce(cardinality(p_stores), 0) = 0     or store_names && p_stores)     as ok_store,
      (coalesce(cardinality(p_categories), 0) = 0 or category = any(p_categories)) as ok_cat
    from base
  ),
  hits as (
    select * from f where ok_brand and ok_store and ok_cat
  ),
  page_rows as (
    select
      row_number() over (order by
        case when p_sort = 'menor-preco' then min_price end asc  nulls last,
        case when p_sort = 'maior-preco' then min_price end desc nulls last,
        case when p_sort = 'desconto'    then discount_pct end desc nulls last,
        case when p_sort = 'recentes'    then updated_at end desc nulls last,
        score desc, offer_count desc, id
      ) as rn,
      hits.*
    from hits
  )
  select jsonb_build_object(
    'total', (select count(*) from hits),
    'hits', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'id', r.id, 'slug', r.slug, 'title', r.title,
               'brand', r.brand, 'category', r.category, 'stores', to_jsonb(r.store_names),
               'minPrice', r.min_price, 'maxPrice', r.max_price, 'offerCount', r.offer_count,
               'discountPct', r.discount_pct, 'imageUrl', r.image_url,
               'updatedAt', extract(epoch from r.updated_at)::bigint
             )) order by r.rn)
      from page_rows r
      where r.rn > (page - 1) * size and r.rn <= page * size
    ), '[]'::jsonb),
    'facets', jsonb_build_object(
      'brand', coalesce((
        select jsonb_object_agg(x.k, x.n) from (
          select brand as k, count(*) as n from f
          where ok_store and ok_cat and brand is not null
          group by brand order by count(*) desc limit 50
        ) x), '{}'::jsonb),
      'stores', coalesce((
        select jsonb_object_agg(x.k, x.n) from (
          select s as k, count(*) as n from f, unnest(f.store_names) as s
          where ok_brand and ok_cat
          group by s order by count(*) desc limit 50
        ) x), '{}'::jsonb),
      'category', coalesce((
        select jsonb_object_agg(x.k, x.n) from (
          select category as k, count(*) as n from f
          where ok_brand and ok_store and category is not null
          group by category order by count(*) desc limit 50
        ) x), '{}'::jsonb)
    )
  ) into result;

  return result;
end $$;

-- ---------- Autocomplete ----------

create or replace function public.suggest_products(p_q text, p_limit int default 6) returns jsonb
language plpgsql
set search_path = public, extensions
as $$
declare
  tsq tsquery := public.build_search_query(p_q);
  nq  text    := public.norm(p_q);
begin
  if tsq is null then
    return '[]'::jsonb;
  end if;
  perform set_config('pg_trgm.word_similarity_threshold', '0.5', true);
  return coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'slug', x.slug, 'title', x.title, 'minPrice', x.min_price,
             'imageUrl', x.image_url, 'offerCount', x.offer_count
           )) order by x.score desc, x.offer_count desc)
    from (
      select slug, title, min_price, image_url, offer_count,
             ts_rank(search_vector, tsq) + word_similarity(nq, public.norm(title)) as score
      from public.products
      where offer_count > 0
        and (search_vector @@ tsq or nq <% public.norm(title))
      order by score desc, offer_count desc
      limit least(greatest(coalesce(p_limit, 6), 1), 10)
    ) x
  ), '[]'::jsonb);
end $$;

grant execute on function public.search_products(text, text[], text[], text[], numeric, numeric, text, int, int) to anon, authenticated, service_role;
grant execute on function public.suggest_products(text, int) to anon, authenticated, service_role;
