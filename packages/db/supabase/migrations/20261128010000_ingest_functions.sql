-- =========================================================
-- Funções usadas pelo worker de ingestão (chamadas via RPC com service role)
-- =========================================================

create or replace function public.slugify(t text) returns text
language sql stable
set search_path = public, extensions
as $$
  select left(trim(both '-' from regexp_replace(lower(unaccent(coalesce(t, ''))), '[^a-z0-9]+', '-', 'g')), 80)
$$;

-- Casa ofertas ainda sem produto:
--   1) mesmo GTIN de um produto existente → vincula
--   2) senão → cria um produto canônico novo a partir da oferta
-- Retorna os ids de TODOS os produtos afetados pelas ofertas informadas
-- (inclui os já vinculados, cujo preço pode ter mudado) para reindexar a busca.
create or replace function public.match_offers(p_offer_ids uuid[]) returns uuid[]
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  r   record;
  pid uuid;
  result uuid[];
begin
  for r in
    select o.id, o.title, o.gtin, o.image_url
    from public.offers o
    where o.id = any(p_offer_ids) and o.product_id is null
  loop
    pid := null;
    if r.gtin is not null then
      select p.id into pid from public.products p where p.gtin = r.gtin;
    end if;

    if pid is null then
      insert into public.products (slug, title, gtin, image_url)
      values (public.slugify(r.title) || '-' || substr(md5(r.id::text), 1, 6), r.title, r.gtin, r.image_url)
      on conflict (gtin) do update set gtin = excluded.gtin
      returning id into pid;
    end if;

    update public.offers set product_id = pid where id = r.id;
  end loop;

  select coalesce(array_agg(distinct o.product_id), '{}') into result
  from public.offers o
  where o.id = any(p_offer_ids) and o.product_id is not null;

  return result;
end $$;

-- Marca como indisponíveis ofertas que não aparecem no feed há N horas.
-- Retorna os produtos afetados (para reindexar).
create or replace function public.expire_stale_offers(p_hours int default 48) returns uuid[]
language sql security definer
set search_path = public
as $$
  with upd as (
    update public.offers set in_stock = false
    where in_stock and last_seen_at < now() - make_interval(hours => p_hours)
    returning product_id
  )
  select coalesce(array_agg(distinct product_id) filter (where product_id is not null), '{}') from upd;
$$;

-- Monta os documentos do índice de busca (formato de ProductDoc em packages/search).
create or replace function public.product_docs(p_ids uuid[]) returns setof jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id',          p.id,
    'slug',        p.slug,
    'title',       p.title,
    'brand',       b.name,
    'category',    c.name,
    'stores',      coalesce(o.stores, '[]'::jsonb),
    'minPrice',    p.min_price,
    'maxPrice',    p.max_price,
    'offerCount',  p.offer_count,
    'discountPct', o.discount_pct,
    'imageUrl',    p.image_url,
    'attributes',  case when p.attributes = '{}'::jsonb then null else p.attributes end,
    'updatedAt',   extract(epoch from p.updated_at)::bigint
  ))
  from public.products p
  left join public.brands b     on b.id = p.brand_id
  left join public.categories c on c.id = p.category_id
  left join lateral (
    select
      jsonb_agg(distinct s.name) as stores,
      max(case when ofr.list_price > ofr.price
               then round((1 - ofr.price / ofr.list_price) * 100, 1) end) as discount_pct
    from public.offers ofr
    join public.stores s on s.id = ofr.store_id
    where ofr.product_id = p.id and ofr.in_stock
  ) o on true
  where p.id = any(p_ids);
$$;

-- Ids de produtos para reindexação completa (paginado por id).
create or replace function public.product_ids_after(p_after uuid, p_limit int default 500) returns uuid[]
language sql stable security definer
set search_path = public
as $$
  select coalesce(array_agg(id), '{}') from (
    select id from public.products
    where p_after is null or id > p_after
    order by id
    limit p_limit
  ) s;
$$;

-- Essas funções são de backend: ninguém além do service role pode chamá-las.
revoke execute on function public.match_offers(uuid[])          from public, anon, authenticated;
revoke execute on function public.expire_stale_offers(int)       from public, anon, authenticated;
revoke execute on function public.product_docs(uuid[])           from public, anon, authenticated;
revoke execute on function public.product_ids_after(uuid, int)   from public, anon, authenticated;
grant  execute on function public.match_offers(uuid[])          to service_role;
grant  execute on function public.expire_stale_offers(int)       to service_role;
grant  execute on function public.product_docs(uuid[])           to service_role;
grant  execute on function public.product_ids_after(uuid, int)   to service_role;
