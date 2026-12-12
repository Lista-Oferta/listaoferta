-- Autocomplete (search_suggest): produtos na mesma ordem da busca (produto principal antes do acessório)
CREATE OR REPLACE FUNCTION public.search_suggest(p_q text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  nq     text := public.norm_key(coalesce(p_q, ''));
  words  text[];
  last_w text;
  head   text;
  tsq    tsquery;
  fixed  text;
  top_w  text;
  alt_q  tsquery;
  res    jsonb;
begin
  if length(nq) < 2 then
    return '{}'::jsonb;
  end if;
  words  := regexp_split_to_array(nq, ' ');
  last_w := words[cardinality(words)];
  head   := btrim(left(nq, length(nq) - length(last_w)));
  tsq    := public.build_search_query(nq);

  -- palavra curta ("cam"): produtos pela palavra completa mais frequente ("camiseta"); o prefixo casaria com o catálogo todo
  -- (número não é completado: "playstation 5" não vira "playstation 50"; e só troca se a troca achar produto)
  if length(last_w) < 4 and last_w ~ '[a-z]' then
    select sw.word into top_w from public.search_words sw
    where sw.word like last_w || '%' order by sw.ndoc desc limit 1;
    if top_w is not null then
      alt_q := public.build_search_query(btrim(head || ' ' || top_w));
      if exists (select 1 from public.products p where p.offer_count > 0 and p.search_vector @@ alt_q) then
        tsq := alt_q;
      end if;
    end if;
  end if;

  -- erro de digitação: troca pelas palavras do catálogo
  if tsq is not null and length(nq) >= 3 and not exists (
       select 1 from public.products p where p.offer_count > 0 and p.search_vector @@ tsq) then
    fixed := public.correct_query(nq);
    if fixed is not null and fixed <> nq then
      tsq := public.build_search_query(fixed);
    else
      fixed := null;
    end if;
  end if;

  with
  sample as materialized (
    select p.id
    from public.products p
    where tsq is not null and p.offer_count > 0 and p.search_vector @@ tsq
    order by ts_rank(p.search_vector, tsq) desc
    limit 1500
  ),
  prod as (
    select p.slug, p.title, p.min_price, p.image_url, p.offer_count, p.discount_pct, p.category_id, p.root_category_id,
           ts_rank(p.search_vector, tsq) + word_similarity(coalesce(fixed, nq), public.norm(p.title))
             + public.search_title_bonus(public.norm(p.title), public.tsquery_words(tsq), coalesce(fixed, nq)) as score
    from sample s join public.products p on p.id = s.id
    order by 8 desc, p.offer_count desc
    limit 300
  ),
  -- completar a última palavra com as mais frequentes do catálogo
  cand as materialized (
    select sw.word, sw.ndoc
    from public.search_words sw
    where length(last_w) >= 2 and sw.word like last_w || '%' and sw.word <> last_w
    order by sw.ndoc desc
    limit 12
  ),
  candq as materialized (
    select c.word, c.ndoc, public.build_search_query(head || ' ' || c.word) as q from cand c
  ),
  terms as (
    select btrim(head || ' ' || c.word) as term, c.ndoc
    from candq c
    where head = '' or exists (
      select 1 from public.products p
      where p.offer_count > 0 and p.search_vector @@ c.q)
    order by c.ndoc desc
    limit 4
  ),
  -- categorias: pelo nome e pelas mais frequentes entre os produtos encontrados
  cats as (
    select c.id, c.name, c.path, c.parent_id, c.product_count, sum(x.w) as w
    from (
      select category_id as id, count(*)::numeric as w from prod group by category_id
      union all
      select c2.id, 1000 from public.categories c2 where public.norm_key(c2.name) like '%' || nq || '%' and c2.product_count > 0
    ) x
    join public.categories c on c.id = x.id
    where c.product_count > 0
    group by c.id, c.name, c.path, c.parent_id, c.product_count
    order by sum(x.w) desc
    limit 4
  ),
  -- marcas (atributo "marca" dos produtos)
  brands as (
    select v as name, 0 as n
    from (
      select distinct o->>0 as v
      from public.category_attributes ca, jsonb_array_elements(ca.options) o
      where ca.key = 'marca' and public.norm_key(o->>0) like nq || '%'
      limit 8
    ) b
    where exists (select 1 from public.products p where p.attrs @> jsonb_build_object('marca', b.v) and p.offer_count > 0)
    order by length(v), v
    limit 3
  ),
  -- lojas (com cupons ativos)
  stores as (
    select s.name, s.slug, s.logo_url,
           (select count(*) from public.coupons c where c.store_id = s.id and c.is_active and (c.expires_at is null or c.expires_at > now())) as coupons
    from public.stores s
    where public.norm_key(s.name) like '%' || nq || '%'
    order by s.tier desc, s.name
    limit 3
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'corrected', fixed,
    'terms', coalesce((select jsonb_agg(term order by ndoc desc) from terms), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object(
        'name', c.name, 'path', c.path, 'products', c.product_count,
        'parent', (select pc.name from public.categories pc where pc.id = c.parent_id)) order by c.w desc) from cats c), '[]'::jsonb),
    'brands', coalesce((select jsonb_agg(jsonb_build_object('name', name)) from brands), '[]'::jsonb),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'slug', slug, 'logo', logo_url, 'coupons', coupons)) from stores), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'slug', slug, 'title', title, 'minPrice', min_price, 'imageUrl', image_url, 'offerCount', offer_count, 'discountPct', discount_pct))
        order by score desc, offer_count desc)
      from (select * from prod order by score desc, offer_count desc limit 6) pp), '[]'::jsonb)
  )) into res;

  return res;
end $function$;
