-- =========================================================
-- Exclusão em massa sem ALTER TABLE (o Postgres recusa desligar o gatilho com a tabela
-- aberta na mesma consulta). O gatilho de estatísticas do produto respeita a bandeira
-- de transação "lo.bulk": offers_bulk_delete liga a bandeira, apaga o lote e recalcula
-- cada produto afetado 1 vez. A bandeira vale só dentro da transação (set_config local).
-- =========================================================

create or replace function public.offers_refresh_product() returns trigger
language plpgsql
as $$
begin
  if current_setting('lo.bulk', true) = 'on' then
    return null; -- exclusão em massa: o produto é recalculado no fim do lote
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.product_id is not null then
    perform public.refresh_product_stats(old.product_id);
  end if;
  if tg_op = 'INSERT' and new.product_id is not null then
    perform public.refresh_product_stats(new.product_id);
  elsif tg_op = 'UPDATE' and new.product_id is not null
        and new.product_id is distinct from old.product_id then
    perform public.refresh_product_stats(new.product_id);
  end if;
  return null;
end $$;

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

  perform set_config('lo.bulk', 'on', true);
  with d as (delete from public.offers where id = any(p_ids) returning product_id)
  select array_agg(distinct product_id) filter (where product_id is not null), count(*) into pids, n from d;
  perform set_config('lo.bulk', 'off', true);

  foreach pid in array coalesce(pids, '{}'::uuid[]) loop
    perform public.refresh_product_stats(pid);
  end loop;
  return n;
end $$;
revoke execute on function public.offers_bulk_delete(uuid[], text, int) from public, anon, authenticated;
