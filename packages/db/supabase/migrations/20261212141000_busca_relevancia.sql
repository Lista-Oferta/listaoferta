set statement_timeout = '120s';
-- Busca melhor (12/12/2026):
-- 1) sinônimos de expressão (ps5 = playstation 5, airfryer = air fryer, robô aspirador = aspirador robô...), com frase exata no tsquery;
-- 2) ordem: o produto principal vem antes do acessório (capa, película, tampa, "... para PS5"), e o termo buscado
--    no começo do título vale mais (Console PlayStation 5 > Tampa do Console PlayStation 5);
-- 3) o autocomplete usa a mesma ordem.

create table if not exists public.search_phrases (
  phrase text primary key,          -- já normalizada (sem acento, minúscula, palavras separadas por 1 espaço)
  alts   text[] not null default '{}'
);
alter table public.search_phrases enable row level security;
revoke all on public.search_phrases from anon, authenticated;

insert into public.search_phrases (phrase, alts) values
  ('ps5', array['playstation 5']),
  ('playstation 5', array['ps5']),
  ('ps4', array['playstation 4']),
  ('playstation 4', array['ps4']),
  ('airfryer', array['air fryer','fritadeira sem oleo']),
  ('air fryer', array['airfryer','fritadeira sem oleo']),
  ('fritadeira sem oleo', array['air fryer','airfryer']),
  ('aspirador robo', array['robo aspirador']),
  ('robo aspirador', array['aspirador robo']),
  ('micro ondas', array['microondas']),
  ('microondas', array['micro ondas']),
  ('maquina de lavar', array['lavadora','lava e seca']),
  ('lavadora', array['maquina de lavar']),
  ('fone de ouvido', array['headphone','headset','earbuds']),
  ('smartwatch', array['relogio inteligente','smart watch']),
  ('smart watch', array['smartwatch','relogio inteligente']),
  ('relogio inteligente', array['smartwatch','smart watch']),
  ('caixa de som', array['caixinha de som','speaker']),
  ('video game', array['videogame','console']),
  ('videogame', array['video game','console']),
  ('pc gamer', array['computador gamer']),
  ('computador gamer', array['pc gamer']),
  ('bike', array['bicicleta']),
  ('cafeteira expresso', array['cafeteira espresso','maquina de cafe expresso']),
  ('kindle', array['e reader'])
on conflict (phrase) do update set alts = excluded.alts;

insert into public.search_synonyms (term, synonyms) values
  ('expresso', array['espresso']),
  ('espresso', array['expresso'])
on conflict do nothing;

-- Expressão → pedaço de tsquery com palavras em sequência ("playstation" <-> "5")
create or replace function public.phrase_tsq(x text)
returns text
language sql immutable
as $$
  select string_agg(
           quote_literal(w) || case when n = cnt and length(w) >= 2 then ':*' else '' end,
           ' <-> ' order by n)
  from (select w, n, count(*) over () cnt
        from unnest(regexp_split_to_array(trim(x), ' +')) with ordinality t(w, n)
        where w <> '') z
$$;

create or replace function public.build_search_query(p_q text)
returns tsquery
language plpgsql stable
set search_path = public, extensions
as $$
declare
  nq    text := ' ' || trim(regexp_replace(public.norm(coalesce(p_q, '')), '[^a-z0-9]+', ' ', 'g')) || ' ';
  r     record;
  w     text;
  alts  text[];
  parts text[] := '{}';
begin
  -- 1) expressões (a mais longa primeiro), viram (frase | alternativas)
  for r in select phrase, sp.alts from public.search_phrases sp order by length(phrase) desc loop
    if position(' ' || r.phrase || ' ' in nq) > 0 then
      parts := parts || ('(' || (select string_agg(public.phrase_tsq(a), ' | ') from unnest(array[r.phrase] || r.alts) a) || ')');
      nq := replace(nq, ' ' || r.phrase || ' ', ' ');
    end if;
  end loop;
  -- 2) palavras soltas, com os sinônimos de palavra
  for w in select unnest(regexp_split_to_array(trim(nq), ' +')) loop
    continue when w = '';
    alts := array[w] || coalesce((select s.synonyms from public.search_synonyms s where s.term = w), '{}');
    parts := parts || ('(' || (
      select string_agg(case when length(a) >= 2 then quote_literal(a) || ':*' else quote_literal(a) end, ' | ')
      from unnest(alts) as a) || ')');
  end loop;
  if cardinality(parts) = 0 then
    return null;
  end if;
  return to_tsquery('simple', array_to_string(parts, ' & '));
end $$;

-- Palavras do tsquery já expandido (com sinônimos): base para achar o termo no título
create or replace function public.tsquery_words(q tsquery)
returns text[]
language sql immutable
as $$
  select coalesce(array_agg(distinct m[1]), '{}')
  from regexp_matches(coalesce(q::text, ''), '''([^'']+)''', 'g') m
  where length(m[1]) >= 2 or m[1] ~ '^[0-9]$'
$$;

-- Ajuste da ordem: termo no começo do título soma; acessório (capa, película, "... para PS5") perde,
-- a não ser que a própria busca peça por ele (busca "capa iphone" continua trazendo capas).
create or replace function public.search_title_bonus(t text, qwords text[], nq text)
returns real
language plpgsql immutable
as $$
declare
  tt    text[] := array_remove(regexp_split_to_array(t, '[^a-z0-9]+'), '');
  i     int;
  pos   int;
  head  text := tt[1];
  bonus real := 0;
  pen   real := 0;
  alt   text;
begin
  if coalesce(cardinality(qwords), 0) = 0 then
    return 0;
  end if;
  for i in 1 .. least(coalesce(cardinality(tt), 0), 12) loop
    if exists (select 1 from unnest(qwords) q where tt[i] like q || '%') then
      pos := i;
      exit;
    end if;
  end loop;
  bonus := case when pos is null then 0 when pos = 1 then 0.5 when pos = 2 then 0.4 when pos = 3 then 0.3 when pos <= 5 then 0.15 else 0 end;

  if head is not null and not exists (select 1 from unnest(qwords) q where head like q || '%' or q like head || '%') then
    if head ~ '^(capas?|capinhas?|case|cases|peliculas?|tampas?|cabos?|carregador(es)?|adaptador(es)?|suportes?|base|bases|dock|refil|refis|reservatorio|filtros?|escovas?|formas?|cestos?|grip|skins?|adesivos?|protetor(es)?|estojos?|pulseiras?|baterias?|fontes?|mangueiras?|sacos?|pecas?|lentes?|alcas?|correias?|bolsas?|capas)$' then
      pen := 0.7;
    elsif head ~ '^(controles?|volantes?|pedais|headsets?|jogos?|cameras?|kit|kits|cartao|cartoes|arandelas?|luminarias?|plafons?|lustres?|abajur|chaveiros?|canecas?|camisetas?|pijamas?|adesivos?|quadros?|posters?)$' then
      pen := 0.25;
    end if;
  end if;

  -- "para PS5", "compatível com iPhone": é acessório do que foi buscado
  if nq !~ '\m(para|compativel)\M' then
    alt := array_to_string(qwords, '|');
    if t ~ ('\m(para|p|compativel com|compativel)\M[^a-z0-9]+([a-z0-9]+[^a-z0-9]+){0,3}(' || alt || ')') then
      pen := greatest(pen, 0.5);
    end if;
  end if;
  return bonus - pen;
end $$;

-- Busca: ordem final com o bônus do título (resto igual à versão anterior)
CREATE OR REPLACE FUNCTION public.search_products(p_q text DEFAULT ''::text, p_brands text[] DEFAULT '{}'::text[], p_stores text[] DEFAULT '{}'::text[], p_categories text[] DEFAULT '{}'::text[], p_min_price numeric DEFAULT NULL::numeric, p_max_price numeric DEFAULT NULL::numeric, p_sort text DEFAULT 'relevancia'::text, p_page integer DEFAULT 1, p_page_size integer DEFAULT 24, p_attrs jsonb DEFAULT '{}'::jsonb, p_min_discount numeric DEFAULT NULL::numeric, p_with_coupon boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  cap        constant int := 2500;
  tsq        tsquery := case when coalesce(trim(p_q), '') = '' then null else public.build_search_query(p_q) end;
  nq         text    := public.norm(coalesce(p_q, ''));
  size       int     := least(greatest(coalesce(p_page_size, 24), 1), 100);
  page       int     := least(greatest(coalesce(p_page, 1), 1), 500);
  v_attrs      jsonb   := coalesce(p_attrs, '{}'::jsonb);
  has_store  boolean := coalesce(cardinality(p_stores), 0) > 0;
  has_cat    boolean := coalesce(cardinality(p_categories), 0) > 0;
  has_disc   boolean := coalesce(p_min_discount, 0) > 0;
  v_coupon boolean := coalesce(p_with_coupon, false);
  has_attr   boolean;
  cat_ids    bigint[];
  one_slug   text;
  one_is_root boolean := false;
  coupon_stores text[];
  corrected  text;
  qwords     text[];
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
    v_attrs := v_attrs || jsonb_build_object('marca', to_jsonb(p_brands));
  end if;
  has_attr := v_attrs <> '{}'::jsonb;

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
  if tsq is null and not has_store and not has_attr and not has_disc and not v_coupon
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

    qwords := public.tsquery_words(tsq);

    match_sql := case when tsq is null then 'true' else 'p.search_vector @@ $1' end;
    rank_sql  := case when tsq is null then order_sql else 'ts_rank(p.search_vector, $1) desc, p.offer_count desc, p.id' end;

    -- Base: texto + preço + categoria (os demais filtros entram nas facetas disjuntivas)
    base_sql := format('p.offer_count > 0 and %s and ($3::numeric is null or p.min_price >= $3) and ($4::numeric is null or p.min_price <= $4)%s',
                       match_sql, case
        when has_cat and one_slug is not null and one_is_root then format(' and p.root_category_id = %s', cat_ids[1])
        when has_cat and one_slug is not null then format(' and p.category_id = %s', cat_ids[1])
        when has_cat then ' and p.category_id = any($8)'
        else '' end);

    if has_store  then filt_sql := filt_sql || ' and p.store_names && $7'; end if;
    if has_disc   then filt_sql := filt_sql || ' and p.discount_pct >= $9'; end if;
    if v_coupon then filt_sql := filt_sql || ' and p.has_coupon'; end if;
    for k in select key from jsonb_object_keys(v_attrs) as key loop
      filt_sql := filt_sql || ' and (' || (
        select string_agg(format('(p.attrs @> %L::jsonb or p.attrs @> %L::jsonb)', jsonb_build_object(k, x), jsonb_build_object(k, jsonb_build_array(x))), ' or ')
        from jsonb_array_elements_text(v_attrs->k) x) || ')';
    end loop;

    execute format('select array(select p.id from public.products p where %s order by %s limit $5)', base_sql, rank_sql)
    into m_ids using tsq, nq, p_min_price, p_max_price, cap + 1, v_attrs, p_stores, cat_ids, p_min_discount, coupon_stores;
    capped := cardinality(m_ids) > cap;

    if capped then
      execute format('select count(*) from public.products p where %s%s', base_sql, filt_sql)
      into total using tsq, nq, p_min_price, p_max_price, cap, v_attrs, p_stores, cat_ids, p_min_discount, coupon_stores;
      if filt_sql <> '' then
        execute format('select array(select p.id from public.products p where %s%s order by %s limit $5)', base_sql, filt_sql, rank_sql)
        into ids using tsq, nq, p_min_price, p_max_price, cap, v_attrs, p_stores, cat_ids, p_min_discount, coupon_stores;
      end if;
    end if;

    with f as (
      select p.id, p.store_names, p.attrs, p.min_price, p.discount_pct, rc.name as category,
             (not has_store  or p.store_names && p_stores)      as ok_store,
             (not has_disc   or p.discount_pct >= p_min_discount) as ok_disc,
             (not v_coupon or p.has_coupon)                    as ok_coupon,
             p.has_coupon,
             array(select e.key from jsonb_each(v_attrs) e
                   where not exists (select 1 from jsonb_array_elements_text(e.value) x(v)
                                     where p.attrs @> jsonb_build_object(e.key, x.v)
                                        or p.attrs @> jsonb_build_object(e.key, jsonb_build_array(x.v)))) as fail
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
              from ok, public.attr_pairs(ok.attrs) e
              where ok_store and ok_disc and ok_coupon and (cardinality(fail) = 0 or fail = array[e.key])
              group by e.key, e.value) z
            group by z.key) a), '{}'::jsonb),
        'discount', (select jsonb_build_object(
            '10', count(*) filter (where discount_pct >= 10), '20', count(*) filter (where discount_pct >= 20),
            '30', count(*) filter (where discount_pct >= 30), '50', count(*) filter (where discount_pct >= 50))
          from ok where ok_store and ok_coupon and cardinality(fail) = 0),
        'coupon', (select count(*) from ok where ok_store and ok_disc and cardinality(fail) = 0 and ok.has_coupon),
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
             else ts_rank(p.search_vector, tsq) + word_similarity(nq, public.norm(p.title))
                  + public.search_title_bonus(public.norm(p.title), qwords, nq) end desc,
        p.offer_count desc, p.id
      limit size offset (page - 1) * size);
  end if;

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', p.id, 'slug', p.slug, 'title', p.title,
           'brand', coalesce(p.attrs->'marca'->>0, p.attrs->>'marca'), 'category', c.name, 'stores', to_jsonb(p.store_names),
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
end $function$;

-- Autocomplete: 200 candidatos pelo índice, reordenados do mesmo jeito
CREATE OR REPLACE FUNCTION public.suggest_products(p_q text, p_limit integer DEFAULT 6)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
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
      nq := fix;
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'slug', x.slug, 'title', x.title, 'minPrice', x.min_price,
           'imageUrl', x.image_url, 'offerCount', x.offer_count
         )) order by x.score desc, x.offer_count desc), '[]'::jsonb)
  into res
  from (
    select c.slug, c.title, c.min_price, c.image_url, c.offer_count,
           c.score + word_similarity(nq, public.norm(c.title)) + public.search_title_bonus(public.norm(c.title), public.tsquery_words(tsq), nq) as score
    from (
      select slug, title, min_price, image_url, offer_count, ts_rank(search_vector, tsq) as score
      from public.products
      where offer_count > 0 and search_vector @@ tsq
      order by score desc, offer_count desc
      limit 200
    ) c
    order by 6 desc, c.offer_count desc
    limit lim
  ) x;
  return res;
end $function$;
