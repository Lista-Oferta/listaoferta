-- =========================================================
-- "Ofertas do momento" (topo da home) com vagas fixas, editáveis em public.home_hero
-- (Supabase → Table Editor). Cada vaga escolhe o melhor produto que casa com o termo
-- (KaBuM primeiro, depois mais lojas, marca e desconto). Se a vaga não achar nada,
-- tenta o termo reserva (fallback_re).
-- =========================================================

-- Air fryer: fixa a Nutribullet 7L (melhor compra) em vez do campeão automático
update public.home_sections set
  pin_terms = '{perfume cebolinha,fone tws aiwa,airfryer nutribullet,gta v,grand theft auto v,gta 5}',
  hit_terms = array_remove(hit_terms, '\m(air ?fryer|fritadeira (eletrica|sem oleo))')
where key = 'ate-500';

create table if not exists public.home_hero (
  position    int primary key,
  label       text not null,
  title_re    text not null,            -- regex sobre norm(título)
  fallback_re text,                     -- regex reserva se nada casar
  categories  text[] not null default '{}',
  min_price   numeric,
  max_price   numeric,
  exclude_re  text
);
alter table public.home_hero enable row level security;

insert into public.home_hero (position, label, title_re, fallback_re, categories, min_price, max_price, exclude_re) values
  (1, 'Perfume do Cebolinha', '\mperfume\M.*\mcebolinha\M', null, '{}', null, null, null),
  (2, 'GTA 5', '\m(gta|grand theft auto) (v|5)\M', '\m(gta|grand theft auto)\M', '{}', null, 800, '\m(capa|case|camiseta|poster|livro|guia)\M'),
  (3, 'Notebook até R$ 4 mil', '\mnotebook\M', null, '{notebooks}', 1800, 4000, '\m(capa|case|mochila|suporte|bolsa|carregador|fonte|bateria|teclado|tela|cooler|base)\M')
on conflict (position) do update set label = excluded.label, title_re = excluded.title_re, fallback_re = excluded.fallback_re,
  categories = excluded.categories, min_price = excluded.min_price, max_price = excluded.max_price, exclude_re = excluded.exclude_re;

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
      where p.offer_count > 0 and p.image_url is not null and p.image_url <> ''
        and public.norm(p.title) ~ re
        and (h.exclude_re is null or public.norm(p.title) !~ h.exclude_re)
        and (cardinality(h.categories) = 0 or c.slug = any(h.categories))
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

select cron.unschedule(jobid) from cron.job where jobname = 'refresh-home-hero';
select cron.schedule('refresh-home-hero', '15 */2 * * *', 'select public.refresh_home_hero()');
select public.refresh_home_hero();
