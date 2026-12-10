-- Variação repetida não bloqueia mais: a importação junta as variações e pode escolher
-- outro id do mesmo modelo; com o bloqueio, o produto sumiria. Apaga os bloqueios de variação.
delete from public.offer_blocks where reason = 'variante';

create or replace function public.trim_store_catalog(p_store bigint)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_cap  int;
  v_name text;
  v_own  text[];
  n      int := 0;
begin
  select coalesce(max_products, 10000), name, own_brands into v_cap, v_name, v_own
  from public.stores where id = p_store;

  -- variações do mesmo produto na mesma loja: fica a mais barata. Sem bloqueio: a importação já
  -- junta as variações (VariantCollector) e pode escolher outro id do mesmo modelo.
  n := public.offers_bulk_delete(array(
    select id from (
      select id, row_number() over (partition by product_id order by price, (variants is null), external_id) as rn
      from public.offers
      where store_id = p_store and product_id is not null
    ) r where rn > 1
  ));

  if (select count(*) from public.offers where store_id = p_store) <= v_cap then
    return n;
  end if;

  -- acima do limite: fica o que mais sai, depois a marca própria, depois o desconto
  n := n + public.offers_bulk_delete(array(
    select id from (
      select o.id, row_number() over (order by
               coalesce(c.n, 0) desc,
               (cardinality(p.store_names) > 1) desc nulls last,
               public.is_own_brand(o.brand, v_name, v_own) desc,
               case when o.list_price > o.price then 1 - o.price / o.list_price else 0 end desc,
               o.price desc,
               o.external_id) as rn
      from public.offers o
      left join public.products p on p.id = o.product_id
      left join (
        select product_id, count(*) as n from public.clicks
        where store_id = p_store and created_at > now() - interval '90 days' and product_id is not null
        group by 1
      ) c on c.product_id = o.product_id
      where o.store_id = p_store
    ) r where rn > v_cap
  ), 'limite', 30);

  return n;
end $$;

