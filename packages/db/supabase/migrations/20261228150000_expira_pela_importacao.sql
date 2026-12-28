-- =========================================================
-- Ofertas que saíram do feed: compara com a última importação da loja, nunca com o relógio.
-- (48 h fixas tirariam produtos bons quando a importação é espaçada ou fica parada.)
--   1. a importação da Awin lê o feed inteiro e, no fim, chama expire_unseen_offers;
--   2. o job do pg_cron é a rede de segurança das outras redes e de feeds que falham.
-- Sempre em lotes de até 2 mil.
-- =========================================================

-- Apaga ofertas da loja não vistas desde p_before (sem bloqueio: se voltar ao feed, entra de novo).
create or replace function public.expire_unseen_offers(p_store bigint, p_before timestamptz, p_limit int default 300)
returns int
language sql security definer
set search_path = public
as $$
  select public.offers_bulk_delete(array(
    select id from public.offers
    where store_id = p_store and last_seen_at < p_before
    order by last_seen_at
    limit least(p_limit, 2000)
  ));
$$;

-- Rede de segurança: atraso em relação à última importação da própria loja (Awin 10 dias; Lomadee e
-- Rakuten 30, porque a API delas não devolve o catálogo todo) ou, se a loja parou de vir, 30 dias
-- em relação à última importação da rede. Se tudo parar, nada é apagado.
create or replace function public.offers_expire_batch(p_limit int default 2000)
returns int
language sql security definer
set search_path = public
as $$
  with loja as (
    select o.store_id, s.network, max(o.last_seen_at) as ult
    from public.offers o join public.stores s on s.id = o.store_id
    group by 1, 2
  ), corte as (
    select store_id,
           greatest(ult - case when network = 'awin' then interval '10 days' else interval '30 days' end,
                    max(ult) over (partition by network) - interval '30 days') as antes
    from loja
  )
  select public.offers_bulk_delete(array(
    select o.id from public.offers o join corte c on c.store_id = o.store_id
    where o.last_seen_at < c.antes
    order by o.last_seen_at
    limit least(p_limit, 2000)
  ));
$$;

-- O Worker de importação ainda chama esta função todo dia: agora ela não faz nada.
create or replace function public.expire_stale_offers(p_hours int default 48) returns uuid[]
language sql security definer
set search_path = public
as $$
  select '{}'::uuid[];
$$;

revoke execute on function public.expire_unseen_offers(bigint, timestamptz, int) from public, anon, authenticated;
revoke execute on function public.offers_expire_batch(int) from public, anon, authenticated;
grant  execute on function public.expire_unseen_offers(bigint, timestamptz, int) to service_role;
grant  execute on function public.offers_expire_batch(int) to service_role;

select cron.schedule('offers-expire', '25 1,7,13,19 * * *',
  $$set statement_timeout = '120s'; select public.offers_expire_batch(2000)$$);
