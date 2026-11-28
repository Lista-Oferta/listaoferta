-- Classificação mais rápida: regex de cada categoria pré-montada (coluna gerada)
-- e reclassificação em lotes paginados por id (evita statement timeout).

alter table public.categories add column if not exists kw_regex text;

create or replace function public.categories_kw_regex() returns trigger
language plpgsql as $$
begin
  new.kw_regex := '\m(' || array_to_string(new.keywords, '|') || ')\M';
  return new;
end $$;

drop trigger if exists categories_kw_regex on public.categories;
create trigger categories_kw_regex
  before insert or update of keywords on public.categories
  for each row execute function public.categories_kw_regex();

update public.categories set keywords = keywords; -- preenche kw_regex

create or replace function public.category_for_title(p_title text) returns bigint
language sql stable
set search_path = public, extensions
as $$
  select c.id
  from public.categories c
  where cardinality(c.keywords) > 0
    and public.norm(p_title) ~ c.kw_regex
  order by c.priority, c.sort_order
  limit 1
$$;

-- Processa até p_limit produtos com id > p_after. Retorna {last_id, updated}; last_id null = acabou.
create or replace function public.classify_products_batch(p_after uuid default null, p_limit int default 2000, p_all boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_last uuid;
  v_updated int;
begin
  with batch as (
    select p.id, p.title
    from public.products p
    where (p_after is null or p.id > p_after)
      and not p.category_locked
      and (p_all or p.category_id is null)
    order by p.id
    limit p_limit
  ),
  target as (
    select b.id,
           public.category_for_product(b.title, (select o.store_id from public.offers o where o.product_id = b.id limit 1)) as cat
    from batch b
  ),
  upd as (
    update public.products p set category_id = t.cat
    from target t
    where p.id = t.id and t.cat is not null and p.category_id is distinct from t.cat
    returning p.id
  )
  select (select max(id::text)::uuid from batch), (select count(*) from upd) into v_last, v_updated;

  return jsonb_build_object('last_id', v_last, 'updated', v_updated);
end $$;

revoke execute on function public.classify_products_batch(uuid, int, boolean) from public, anon, authenticated;
grant  execute on function public.classify_products_batch(uuid, int, boolean) to service_role;

create index if not exists offers_product_store_idx on public.offers (product_id, store_id);
