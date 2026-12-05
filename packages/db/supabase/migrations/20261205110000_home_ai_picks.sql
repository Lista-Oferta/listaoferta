-- Curadoria diária com IA (apps/studio/scripts/home-curate.ts, GitHub Actions às 6h):
-- a IA escolhe, entre produtos reais do site, os mais desejados do momento (novidades, tendências,
-- categorias "sexy" e marcas boas). Guardamos só os ids; o resto vem do banco (preço sempre atual).
--   kind 'hero'      → vagas do topo (slot = position do home_hero; rank = ordem de preferência)
--   kind 'destaques' → "Destaques do dia" (slot = persona 1..4; rank = ordem)
create table if not exists public.home_ai_picks (
  kind       text not null check (kind in ('hero', 'destaques')),
  slot       int  not null,
  rank       int  not null,
  product_id uuid not null references public.products (id) on delete cascade,
  reason     text,
  day        date not null default current_date,
  primary key (kind, slot, rank)
);
alter table public.home_ai_picks enable row level security;

-- Topo: a vaga com escolha da IA (de até 2 dias atrás) usa o 1º produto ainda ativo, com foto;
-- sem escolha válida, segue a regra fixa da vaga (regex), como antes.
create or replace function public.refresh_home_hero() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
declare
  h record;
  pick jsonb;
  out jsonb := '[]'::jsonb;
  re text;
begin
  for h in select * from public.home_hero order by position loop
    pick := null;
    select jsonb_strip_nulls(jsonb_build_object(
             'id', p.id, 'slug', p.slug, 'title', p.title, 'category', c.name,
             'stores', to_jsonb(p.store_names), 'minPrice', p.min_price, 'maxPrice', p.max_price,
             'offerCount', p.offer_count, 'discountPct', p.discount_pct, 'imageUrl', p.image_url))
      into pick
    from public.home_ai_picks a
    join public.products p on p.id = a.product_id
    join public.categories c on c.id = p.category_id
    where a.kind = 'hero' and a.slot = h.position and a.day >= current_date - 2
      and p.offer_count > 0 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
      and not exists (select 1 from jsonb_array_elements(out) e where e->>'id' = p.id::text)
    order by a.rank
    limit 1;

    if pick is null then
      foreach re in array array_remove(array[h.title_re, h.fallback_re], null) loop
        select jsonb_strip_nulls(jsonb_build_object(
                 'id', p.id, 'slug', p.slug, 'title', p.title, 'category', c.name,
                 'stores', to_jsonb(p.store_names), 'minPrice', p.min_price, 'maxPrice', p.max_price,
                 'offerCount', p.offer_count, 'discountPct', p.discount_pct, 'imageUrl', p.image_url))
          into pick
        from public.products p
        join public.categories c on c.id = p.category_id
        where p.offer_count > 0 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
          and public.norm(p.title) ~ re
          and (h.exclude_re is null or public.norm(p.title) !~ h.exclude_re)
          and (cardinality(h.categories) = 0 or c.slug = any(h.categories))
          and (cardinality(h.stores) = 0 or p.store_names && h.stores)
          and (h.min_price is null or p.min_price >= h.min_price)
          and (h.max_price is null or p.min_price <= h.max_price)
          and not exists (select 1 from jsonb_array_elements(out) e where e->>'id' = p.id::text)
        order by ('Kabum' = any(p.store_names)) desc, least(p.offer_count, 6) desc,
                 (p.attrs ? 'marca') desc, coalesce(least(p.discount_pct, 40), 0) desc, p.min_price desc
        limit 1;
        exit when pick is not null;
      end loop;
    end if;
    if pick is not null then out := out || jsonb_build_array(pick); end if;
  end loop;

  insert into public.home_cache (key, data, updated_at) values ('hero', out, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_home_hero() from public, anon, authenticated;
grant  execute on function public.refresh_home_hero() to service_role;

-- "Destaques do dia" da IA → home_cache 'section:destaques-ia': até 3 por persona, intercaladas
-- (persona 1, 2, 3, 4, 1, 2...), só produtos ativos com foto. Sem escolha recente, apaga a chave
-- (o site volta às vitrines persona-*).
create or replace function public.refresh_home_ai() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '60s'
as $$
declare
  out jsonb;
  ceb jsonb;
begin
  with ok as (
    select a.slot, a.rank, p.*, c.name as cat_name,
           row_number() over (partition by a.slot order by a.rank) as n
    from public.home_ai_picks a
    join public.products p on p.id = a.product_id
    join public.categories c on c.id = p.category_id
    where a.kind = 'destaques' and a.day >= current_date - 2
      and p.offer_count > 0 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
  )
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', id, 'slug', slug, 'title', title, 'category', cat_name,
           'stores', to_jsonb(store_names), 'minPrice', min_price, 'maxPrice', max_price,
           'offerCount', offer_count, 'discountPct', discount_pct, 'imageUrl', image_url)) order by n, slot)
    into out
  from ok where n <= 3;

  -- regra do dono: o perfume do Cebolinha entra sempre em 1º nos "Destaques do dia" quando existir (sem repetir)
  select jsonb_strip_nulls(jsonb_build_object(
           'id', p.id, 'slug', p.slug, 'title', p.title, 'category', c.name,
           'stores', to_jsonb(p.store_names), 'minPrice', p.min_price, 'maxPrice', p.max_price,
           'offerCount', p.offer_count, 'discountPct', p.discount_pct, 'imageUrl', p.image_url))
    into ceb
  from public.products p
  join public.categories c on c.id = p.category_id
  where p.offer_count > 0 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
    and public.norm(p.title) ~ '\mperfume\M.*\mcebolinha\M'
  order by least(p.offer_count, 6) desc, p.min_price
  limit 1;
  if ceb is not null and out is not null then
    out := jsonb_build_array(ceb) || coalesce((select jsonb_agg(e) from jsonb_array_elements(out) e where e->>'id' <> ceb->>'id'), '[]'::jsonb);
  end if;

  if out is null or jsonb_array_length(out) < 8 then
    delete from public.home_cache where key = 'section:destaques-ia';
  else
    insert into public.home_cache (key, data, updated_at) values ('section:destaques-ia', out, now())
    on conflict (key) do update set data = excluded.data, updated_at = now();
  end if;
end $$;
revoke execute on function public.refresh_home_ai() from public, anon, authenticated;
grant  execute on function public.refresh_home_ai() to service_role;

-- a cada 2 h, junto do topo (produto que saiu do ar dá lugar ao próximo da lista da IA)
select cron.unschedule('refresh-home-ai') where exists (select 1 from cron.job where jobname = 'refresh-home-ai');
select cron.schedule('refresh-home-ai', '17 */2 * * *', 'select public.refresh_home_ai()');
