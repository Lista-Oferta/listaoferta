-- =========================================================
-- Pré-cálculo do que a home e o menu usam (evita consultas pesadas a cada visita,
-- que estouravam o statement_timeout de 3 s do papel anônimo no plano gratuito).
--   - categories.product_count: produtos disponíveis por categoria
--   - home_cache: vitrine "Ofertas em destaque" (geral e por categoria)
-- Atualizado a cada 30 min pelo pg_cron e sob demanda: select refresh_home_cache();
-- =========================================================

alter table public.categories add column if not exists product_count int not null default 0;

create table if not exists public.home_cache (
  key        text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.home_cache enable row level security;
drop policy if exists "public read" on public.home_cache;
create policy "public read" on public.home_cache for select using (true);

-- Cálculo da vitrine (mesma regra de antes), agora só usado pelo refresh
create or replace function public.compute_featured(p_category_slug text default null, p_limit int default 24)
returns jsonb
language sql stable
set search_path = public, extensions
as $$
  with candidates as (
    select p.*, c.slug as cat_slug, c.name as cat_name,
           row_number() over (partition by p.category_id order by p.discount_pct desc, p.offer_count desc, p.updated_at desc) as rn
    from public.products p
    join public.categories c on c.id = p.category_id
    where p.offer_count > 0
      and p.image_url is not null and p.image_url <> ''
      and p.discount_pct between 10 and 85
      and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|drageas?|generico|bula|ampola|pomada|xarope|colirio|solucao oral|suspensao oral)\M'
      and public.norm(p.title) !~ '[0-9] ?mg'
      and (p_category_slug is null or c.slug = p_category_slug)
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', x.id, 'slug', x.slug, 'title', x.title, 'category', x.cat_name,
           'stores', to_jsonb(x.store_names), 'minPrice', x.min_price, 'maxPrice', x.max_price,
           'offerCount', x.offer_count, 'discountPct', x.discount_pct, 'imageUrl', x.image_url
         )) order by x.ord), '[]'::jsonb)
  from (
    select *, row_number() over (order by rn, discount_pct desc, offer_count desc) as ord
    from candidates
    where p_category_slug is not null or rn <= 2
    order by rn, discount_pct desc, offer_count desc
    limit least(greatest(coalesce(p_limit, 24), 1), 48)
  ) x
$$;

create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
declare c record;
begin
  update public.categories cat set product_count = coalesce(s.n, 0)
  from (
    select c2.id, count(p.id)::int as n
    from public.categories c2
    left join public.products p on p.category_id = c2.id and p.offer_count > 0
    group by c2.id
  ) s
  where s.id = cat.id;

  insert into public.home_cache (key, data, updated_at)
  values ('featured:all', public.compute_featured(null, 24), now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  for c in select slug from public.categories where product_count > 0 loop
    insert into public.home_cache (key, data, updated_at)
    values ('featured:' || c.slug, public.compute_featured(c.slug, 24), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();
  end loop;
end $$;

revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
revoke execute on function public.compute_featured(text, int) from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;

-- Leituras rápidas usadas pelo site
create or replace function public.category_counts() returns table (
  id bigint, slug text, name text, image_url text, description text, sort_order int, products bigint
)
language sql stable
as $$
  select c.id, c.slug, c.name, c.image_url, c.description, c.sort_order, c.product_count::bigint as products
  from public.categories c
  order by c.sort_order
$$;

create or replace function public.featured_products(p_category_slug text default null, p_limit int default 12)
returns jsonb
language sql stable
as $$
  select coalesce(
    (select jsonb_path_query_array(h.data, ('$[0 to ' || (least(greatest(coalesce(p_limit, 12), 1), 48) - 1) || ']')::jsonpath)
     from public.home_cache h
     where h.key = 'featured:' || coalesce(p_category_slug, 'all')),
    '[]'::jsonb)
$$;

grant execute on function public.category_counts() to anon, authenticated, service_role;
grant execute on function public.featured_products(text, int) to anon, authenticated, service_role;

-- Agendamento no próprio banco
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'refresh-home-cache';
select cron.schedule('refresh-home-cache', '*/30 * * * *', 'select public.refresh_home_cache()');

-- Primeira carga
select public.refresh_home_cache();
