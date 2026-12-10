-- =========================================================
-- Catálogo enxuto: o banco gratuito (500 MB) estourou com 315 mil ofertas.
-- Regras (valem na importação, apps/ingest/src/sync.ts, e na limpeza constante abaixo):
--   1. fora de estoque não entra; a que esgota é apagada;
--   2. link morto é apagado e bloqueado por 90 dias (o feed insiste em mandar);
--   3. 1 oferta por modelo em cada loja: cores/tamanhos viram listas em offers.variants;
--   4. abaixo de R$ 20 não entra;
--   5. até stores.max_products (padrão 10 mil) produtos por loja: ficam os que mais saem
--      (cliques em 90 dias, vendidos em 2+ lojas), depois a marca própria da loja, depois o desconto;
--   6. produto sem oferta há 7 dias é apagado; o slug vira 301 para a categoria (product_gone).
-- =========================================================

alter table public.stores add column if not exists max_products int;               -- null = 10 mil
alter table public.stores add column if not exists own_brands text[] not null default '{}'; -- marcas próprias além do nome da loja
alter table public.offers add column if not exists variants jsonb;                  -- {"cor": [...], "tamanho": [...], "opcao": [...]}

-- Ofertas que a importação não deve trazer de volta (só ids: ocupa pouco)
create table if not exists public.offer_blocks (
  store_id    bigint not null references public.stores(id) on delete cascade,
  external_id text   not null,
  reason      text   not null,          -- link_morto | variante | limite
  until       timestamptz,              -- null = para sempre
  primary key (store_id, external_id)
);
alter table public.offer_blocks enable row level security;

-- Produtos apagados: a página antiga redireciona (301) para a categoria
create table if not exists public.product_gone (
  slug          text primary key,
  category_path text,
  gone_at       timestamptz not null default now()
);
alter table public.product_gone enable row level security;
drop policy if exists "public read" on public.product_gone;
create policy "public read" on public.product_gone for select using (true);

-- ---------- Importação ----------

-- Antes de gravar um lote de uma loja: apaga as que esgotaram/ficaram baratas (p_gone)
-- e devolve o que a loja já tem, o limite e as bloqueadas.
create or replace function public.offer_import_prepare(p_store bigint, p_ids text[], p_gone text[])
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  v_count int;
  v_cap   int;
begin
  if coalesce(cardinality(p_gone), 0) > 0 then
    delete from public.offers where store_id = p_store and external_id = any(p_gone);
  end if;
  select count(*) into v_count from public.offers where store_id = p_store;
  select coalesce(max_products, 10000) into v_cap from public.stores where id = p_store;
  return jsonb_build_object(
    'count', v_count,
    'cap', coalesce(v_cap, 10000),
    'existing', coalesce((select jsonb_agg(external_id) from public.offers
                          where store_id = p_store and external_id = any(p_ids)), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(external_id) from public.offer_blocks
                         where store_id = p_store and external_id = any(p_ids)
                           and (until is null or until > now())), '[]'::jsonb)
  );
end $$;

-- Para ordenar um feed inteiro antes de gravar (scripts/awin-feeds.ts):
-- nome, marcas próprias, limite e as páginas (link sem parâmetros) dos produtos que mais saem.
create or replace function public.store_import_info(p_network text, p_network_store_id text)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'name', s.name,
    'own_brands', to_jsonb(s.own_brands),
    'cap', coalesce(s.max_products, 10000),
    'hot_pages', coalesce((
      select jsonb_agg(distinct lower(split_part(split_part(o.url, '?', 1), '#', 1)))
      from public.offers o
      join public.products p on p.id = o.product_id
      where o.store_id = s.id
        and (cardinality(p.store_names) > 1
             or exists (select 1 from public.clicks c
                        where c.store_id = s.id and c.product_id = o.product_id
                          and c.created_at > now() - interval '90 days'))
    ), '[]'::jsonb)
  )
  from public.stores s
  where s.network = p_network and s.network_store_id = p_network_store_id;
$$;

-- ---------- Limpeza constante ----------

-- Marca própria: a marca é o nome da loja (ou começa com ele) ou está em own_brands.
create or replace function public.is_own_brand(p_brand text, p_store_name text, p_own text[])
returns boolean
language sql immutable
set search_path = public
as $$
  select coalesce(p_brand, '') <> '' and (
    regexp_replace(public.norm(p_brand), '[^a-z0-9]', '', 'g') = regexp_replace(public.norm(p_store_name), '[^a-z0-9]', '', 'g')
    or (length(regexp_replace(public.norm(p_store_name), '[^a-z0-9]', '', 'g')) >= 4
        and regexp_replace(public.norm(p_brand), '[^a-z0-9]', '', 'g')
            like regexp_replace(public.norm(p_store_name), '[^a-z0-9]', '', 'g') || '%')
    or public.norm(p_brand) = any(select public.norm(x) from unnest(coalesce(p_own, '{}')) x)
  );
$$;

-- Limita a loja aos melhores produtos (1 oferta por produto, até o limite). Devolve o que apagou.
create or replace function public.trim_store_catalog(p_store bigint)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  v_cap  int;
  v_name text;
  v_own  text[];
  n_var  int := 0;
  n_cap  int := 0;
begin
  select coalesce(max_products, 10000), name, own_brands into v_cap, v_name, v_own
  from public.stores where id = p_store;

  -- variações do mesmo produto na mesma loja: fica a mais barata (bloqueia as outras por 30 dias)
  with ranked as (
    select id, external_id,
           row_number() over (partition by product_id order by price, (variants is null), external_id) as rn
    from public.offers
    where store_id = p_store and product_id is not null
  ), del as (
    delete from public.offers o using ranked r
    where o.id = r.id and r.rn > 1
    returning o.external_id
  ), blk as (
    insert into public.offer_blocks (store_id, external_id, reason, until)
    select p_store, external_id, 'variante', now() + interval '30 days' from del
    on conflict (store_id, external_id) do update set reason = excluded.reason, until = excluded.until
    returning 1
  )
  select count(*) into n_var from blk;

  if (select count(*) from public.offers where store_id = p_store) <= v_cap then
    return n_var;
  end if;

  -- acima do limite: fica o que mais sai, depois a marca própria, depois o desconto
  with clk as (
    select product_id, count(*) as n
    from public.clicks
    where store_id = p_store and created_at > now() - interval '90 days' and product_id is not null
    group by 1
  ), ranked as (
    select o.id, o.external_id,
           row_number() over (order by
             coalesce(c.n, 0) desc,
             (cardinality(p.store_names) > 1) desc nulls last,
             public.is_own_brand(o.brand, v_name, v_own) desc,
             case when o.list_price > o.price then 1 - o.price / o.list_price else 0 end desc,
             o.price desc,
             o.external_id) as rn
    from public.offers o
    left join public.products p on p.id = o.product_id
    left join clk c on c.product_id = o.product_id
    where o.store_id = p_store
  ), del as (
    delete from public.offers o using ranked r
    where o.id = r.id and r.rn > v_cap
    returning o.external_id
  ), blk as (
    insert into public.offer_blocks (store_id, external_id, reason, until)
    select p_store, external_id, 'limite', now() + interval '30 days' from del
    on conflict (store_id, external_id) do update set reason = excluded.reason, until = excluded.until
    returning 1
  )
  select count(*) into n_cap from blk;

  return n_var + n_cap;
end $$;

-- Limpeza completa (cron a cada 6 h). p_batch limita cada etapa para não travar o banco.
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
  with d as (
    select id, store_id, external_id from public.offers where link_dead_at is not null limit p_batch
  ), b as (
    insert into public.offer_blocks (store_id, external_id, reason, until)
    select store_id, external_id, 'link_morto', now() + interval '90 days' from d
    on conflict (store_id, external_id) do update set reason = excluded.reason, until = excluded.until
  )
  delete from public.offers o using d where o.id = d.id;
  get diagnostics n_dead = row_count;

  -- fora de estoque
  delete from public.offers where id in (select id from public.offers where not in_stock limit p_batch);
  get diagnostics n_stock = row_count;

  -- abaixo de R$ 20
  delete from public.offers where id in (select id from public.offers where price < 20 limit p_batch);
  get diagnostics n_cheap = row_count;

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

revoke execute on function public.offer_import_prepare(bigint, text[], text[]) from public, anon, authenticated;
revoke execute on function public.store_import_info(text, text)              from public, anon, authenticated;
revoke execute on function public.trim_store_catalog(bigint)                 from public, anon, authenticated;
revoke execute on function public.catalog_cleanup(int)                       from public, anon, authenticated;
grant  execute on function public.offer_import_prepare(bigint, text[], text[]) to service_role;
grant  execute on function public.store_import_info(text, text)              to service_role;

select cron.unschedule('catalog-cleanup') where exists (select 1 from cron.job where jobname = 'catalog-cleanup');
select cron.schedule('catalog-cleanup', '50 2,8,14,20 * * *', $$select public.catalog_cleanup()$$);

-- ---------- Índices sem uso (≈ 35 MB) ----------
drop index if exists public.offers_gtin_idx;              -- 0 usos
drop index if exists public.offers_last_seen_at_idx;      -- 13 usos (só o expire diário)
drop index if exists public.products_avail_updated_idx;   -- 12 usos
