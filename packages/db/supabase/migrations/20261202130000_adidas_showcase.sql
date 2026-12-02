-- adidas (Awin, 02/12/2026): vitrine "Ofertas adidas" ao lado da KaBuM! em "Ofertas em destaque" e 1 vaga no topo.

-- 1. Vitrine: só adidas, mix dos campeões (ordem = prioridade): tênis ícones e de corrida, chuteira, camisa de time...
insert into public.home_sections (key, title, subtitle, position, active, in_chips, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
values (
  'adidas', 'Ofertas adidas', 'Tênis Samba, Campus e Ultraboost, chuteiras, camisas de time e roupas esportivas com desconto',
  2, true, true, '{adidas}', '{adidas}', 99, null, 16, 2,
  array[
    '^tenis\M.*\m(samba|gazelle|campus|superstar|forum|handball spezial|sl 72|stan smith)\M',
    '^tenis\M.*\m(ultraboost|adizero|supernova|duramo|runfalcon|response|adistar)\M',
    '^chuteira\M',
    '^camisa\M.*\m(flamengo|sao paulo|internacional|fluminense|argentina|alemanha|espanha|real madrid|juventus|arsenal|bayern|manchester united)\M',
    '^(jaqueta|agasalho)\M',
    '^moletom\M',
    '^calca\M',
    '^camiseta\M',
    '^chinelo\M',
    '^shorts\M',
    '^bone\M',
    '^mochila\M',
    '^(legging|top)\M',
    '^tenis\M'
  ],
  array['meia', 'meias', 'cadarco', 'palmilha', 'garrafa', 'squeeze', 'caneleira']
)
on conflict (key) do update set
  title = excluded.title, subtitle = excluded.subtitle, position = excluded.position, active = excluded.active,
  in_chips = excluded.in_chips, stores = excluded.stores, boost_stores = excluded.boost_stores,
  min_price = excluded.min_price, max_price = excluded.max_price, max_items = excluded.max_items,
  per_category = excluded.per_category, hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms;

-- "Até R$ 500" passa para depois da adidas (ordem: Destaques, KaBuM!, adidas, Até R$ 500, ...)
update public.home_sections set position = 3 where key = 'ate-500';

-- 2. Topo: vagas podem exigir loja; a vaga 2 (kit teclado e mouse, que substituía o GTA 5) vira um tênis adidas
alter table public.home_hero add column if not exists stores text[] not null default '{}';

update public.home_hero set
  label = 'Tênis adidas',
  title_re = '^tenis\M.*\m(samba|gazelle|campus|superstar|forum|ultraboost|adizero|handball spezial|stan smith)\M',
  fallback_re = '^tenis\M',
  categories = '{}', min_price = 199, max_price = 1200,
  exclude_re = '\m(infantil|bebe|kids)\M',
  stores = '{adidas}'
where position = 2;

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
    if pick is not null then out := out || jsonb_build_array(pick); end if;
  end loop;

  insert into public.home_cache (key, data, updated_at) values ('hero', out, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_home_hero() from public, anon, authenticated;
grant  execute on function public.refresh_home_hero() to service_role;
