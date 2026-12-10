-- =========================================================
-- Catálogo enxuto: exclusão em massa rápida.
-- Apagar oferta por oferta disparava o recálculo do produto a cada linha (um produto com
-- 20 variações era recalculado 20 vezes). Aqui o gatilho fica desligado só durante o lote
-- (dentro da mesma transação: se der erro, volta tudo) e cada produto é recalculado 1 vez.
-- =========================================================

create or replace function public.offers_bulk_delete(p_ids uuid[], p_reason text default null, p_days int default null)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  n    int;
  pids uuid[];
  pid  uuid;
begin
  if coalesce(cardinality(p_ids), 0) = 0 then return 0; end if;

  if p_reason is not null then
    insert into public.offer_blocks (store_id, external_id, reason, until)
    select store_id, external_id, p_reason,
           case when p_days is null then null else now() + make_interval(days => p_days) end
    from public.offers where id = any(p_ids)
    on conflict (store_id, external_id) do update set reason = excluded.reason, until = excluded.until;
  end if;

  alter table public.offers disable trigger offers_product_stats;
  with d as (delete from public.offers where id = any(p_ids) returning product_id)
  select array_agg(distinct product_id) filter (where product_id is not null), count(*) into pids, n from d;
  alter table public.offers enable trigger offers_product_stats;

  foreach pid in array coalesce(pids, '{}'::uuid[]) loop
    perform public.refresh_product_stats(pid);
  end loop;
  return n;
end $$;
revoke execute on function public.offers_bulk_delete(uuid[], text, int) from public, anon, authenticated;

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

  -- variações do mesmo produto na mesma loja: fica a mais barata (as outras ficam bloqueadas 30 dias)
  n := public.offers_bulk_delete(array(
    select id from (
      select id, row_number() over (partition by product_id order by price, (variants is null), external_id) as rn
      from public.offers
      where store_id = p_store and product_id is not null
    ) r where rn > 1
  ), 'variante', 30);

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

create or replace function public.catalog_cleanup(p_batch int default 20000)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  n_dead int; n_stock int; n_cheap int; n_trim int := 0; n_prod int; n_hist int; s record;
begin
  delete from public.offer_blocks where until < now();

  -- link morto: bloqueia por 90 dias e apaga
  n_dead := public.offers_bulk_delete(array(
    select id from public.offers where link_dead_at is not null limit p_batch), 'link_morto', 90);
  -- fora de estoque
  n_stock := public.offers_bulk_delete(array(
    select id from public.offers where not in_stock limit p_batch));
  -- abaixo de R$ 20
  n_cheap := public.offers_bulk_delete(array(
    select id from public.offers where price < 20 limit p_batch));

  -- variações e limite por loja (só lojas com variação repetida ou acima do limite)
  for s in
    select o.store_id
    from public.offers o join public.stores st on st.id = o.store_id
    group by o.store_id, st.max_products
    having count(*) > coalesce(st.max_products, 10000)
        or count(*) > count(distinct o.product_id) + count(*) filter (where o.product_id is null)
  loop
    n_trim := n_trim + public.trim_store_catalog(s.store_id);
  end loop;

  -- produtos sem oferta há 7 dias (sem alerta de preço ativo): 301 para a categoria
  with d as (
    select p.id, p.slug, c.path
    from public.products p
    left join public.categories c on c.id = p.category_id
    where p.offer_count = 0
      and p.updated_at < now() - interval '7 days'
      and not exists (select 1 from public.offers o where o.product_id = p.id)
      and not exists (select 1 from public.price_alerts a where a.product_id = p.id and a.active)
    limit p_batch
  ), g as (
    insert into public.product_gone (slug, category_path)
    select distinct on (slug) slug, path from (
      select slug, path from d
      union all
      select r.slug, d.path from public.product_redirects r join d on d.id = r.product_id
    ) x
    on conflict (slug) do update set category_path = excluded.category_path, gone_at = now()
  )
  delete from public.products p using d where p.id = d.id;
  get diagnostics n_prod = row_count;

  delete from public.price_history where captured_at < now() - interval '180 days';
  get diagnostics n_hist = row_count;

  return jsonb_build_object('link_morto', n_dead, 'fora_estoque', n_stock, 'abaixo_20', n_cheap,
                            'variacao_e_limite', n_trim, 'produtos', n_prod, 'historico', n_hist);
end $$;
