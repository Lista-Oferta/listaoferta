-- =========================================================
-- Regras da home (01/12/2026)
--  - "Até R$ 500" é a vitrine padrão (1ª): mix de livros, Funko, tênis, fones, air fryer, perfumes...
--  - "Ofertas KaBuM!" em 2º: só KaBuM, só categorias de interesse amplo (sem placa-mãe, cabos etc.)
--  - pin_terms: produtos fixados por texto (ex.: perfume do Cebolinha fica sempre na "Até R$ 500")
-- =========================================================
alter table public.home_sections add column if not exists pin_terms text[] not null default '{}';

update public.home_sections set position = position + 2 where key not in ('ate-500', 'tecnologia');

update public.home_sections set
  position = 0,
  title = 'Até R$ 500: os mais desejados',
  subtitle = 'Livros, Funko, tênis, fones, air fryer, perfumes e mais',
  categories = '{hqs-mangas,literatura,infantis-juvenis,colecionaveis,brinquedos,tenis,fones,audio,smartwatches,cozinha-eletro,perfumes,acessorios-gamer,jogos-games,cuidados-pessoais,acessorios-celular}',
  boost = '{air ?fryer,fritadeira,funko,lego,perfume,tenis,fone,headset,jbl,smartwatch,kindle,box,caixa de som,mangá,manga}',
  pin_terms = '{perfume cebolinha}',
  min_price = 30, max_price = 500, per_category = 2, max_items = 16
where key = 'ate-500';

update public.home_sections set
  position = 1,
  title = 'Ofertas KaBuM!',
  subtitle = 'Notebooks, celulares, fones, games, TVs e eletro com preço KaBuM!',
  categories = '{notebooks,smartphones,smartwatches,fones,audio,tvs,consoles,cadeiras-gamer,monitores,tablets,cameras-drones,cozinha-eletro,aspiradores,ar-ventilacao,geladeiras,lavadoras}',
  boost = '{notebook gamer,rtx,iphone,galaxy,ps5,playstation,xbox,nintendo,smart ?tv,headset,fone,air ?fryer,robo aspirador,monitor gamer}',
  stores = '{Kabum}', boost_stores = '{Kabum}',
  min_price = 150, max_price = null, per_category = 2, max_items = 16
where key = 'tecnologia';

create or replace function public.refresh_home_curation() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '300s'
as $$
declare
  s record;
  boost_re text;
  pin_re   text;
begin
  perform public.refresh_store_flags();
  -- Nota dos cupons ativos (só grava se mudou)
  update public.coupons c
  set score = x.sc
  from (
    select c2.id, public.coupon_score(c2.discount_type, c2.discount_value, c2.title, c2.description, c2.min_purchase, c2.code, st.tier) as sc
    from public.coupons c2 join public.stores st on st.id = c2.store_id
    where c2.is_active
  ) x
  where x.id = c.id and c.score is distinct from x.sc;

  -- Cupons da home: os melhores, 1 por loja
  insert into public.home_cache (key, data, updated_at)
  select 'coupons:home', coalesce(jsonb_agg(x.j order by x.score desc), '[]'::jsonb), now()
  from (
    select y.j, y.score
    from (
      select c.score, jsonb_build_object(
               'id', c.id, 'code', c.code, 'title', c.title, 'description', c.description,
               'discount_type', c.discount_type, 'discount_value', c.discount_value, 'expires_at', c.expires_at,
               'stores', jsonb_build_object('name', st.name, 'slug', st.slug, 'logo_url', st.logo_url, 'website_url', st.website_url)) as j,
             row_number() over (partition by c.store_id order by c.score desc, c.discount_value desc nulls last) as rn
      from public.coupons c
      join public.stores st on st.id = c.store_id
      where c.is_active and (c.expires_at is null or c.expires_at > now()) and st.tier > 0 and c.score is not null and st.has_products
    ) y
    where y.rn = 1
    order by y.score desc
    limit 8
  ) x
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- Cupons por loja em destaque (vitrines de loja)
  insert into public.home_cache (key, data, updated_at)
  select 'coupons:store:' || st.slug, coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'code', c.code, 'title', c.title, 'description', c.description,
           'discount_type', c.discount_type, 'discount_value', c.discount_value, 'expires_at', c.expires_at,
           'stores', jsonb_build_object('name', st.name, 'slug', st.slug, 'logo_url', st.logo_url, 'website_url', st.website_url))
           order by c.score desc nulls last) filter (where c.id is not null), '[]'::jsonb), now()
  from public.stores st
  left join lateral (
    select * from public.coupons c
    where c.store_id = st.id and c.is_active and (c.expires_at is null or c.expires_at > now())
    order by c.score desc nulls last limit 6
  ) c on true
  where st.name in (select unnest(hs.stores) from public.home_sections hs where hs.active)
  group by st.slug
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- Lojas em destaque (faixa "cupons das suas lojas favoritas")
  insert into public.home_cache (key, data, updated_at)
  select 'stores:featured', coalesce(jsonb_agg(j order by ord), '[]'::jsonb), now()
  from (
    select jsonb_build_object(
             'name', st.name, 'slug', st.slug, 'logo_url', st.logo_url,
             'color', coalesce(st.brand_color, '#03183a'), 'mode', coalesce(st.logo_mode, 'white'),
             'coupons', agg.n, 'best', agg.best) as j,
           row_number() over (order by st.tier desc, agg.top_score desc) as ord
    from public.stores st
    join lateral (
      select count(*) as n, max(c.score) as top_score,
             (array_agg(jsonb_build_object('discount_type', c.discount_type, 'discount_value', c.discount_value) order by c.score desc))[1] as best
      from public.coupons c
      where c.store_id = st.id and c.is_active and (c.expires_at is null or c.expires_at > now())
    ) agg on agg.n > 0
    where st.tier > 0 and st.logo_url is not null and st.has_products
    order by st.tier desc, agg.top_score desc
    limit 12
  ) t
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- Vitrines
  for s in select * from public.home_sections where active order by position loop
    boost_re := case when cardinality(s.boost) > 0 then '\m(' || array_to_string(s.boost, '|') || ')\M' end;
    -- "perfume cebolinha" → perfume.*cebolinha (todas as palavras, nessa ordem)
    pin_re := case when cardinality(s.pin_terms) > 0 then
      '(' || array_to_string(array(select replace(public.norm(t), ' ', '.*') from unnest(s.pin_terms) t), '|') || ')' end;
    insert into public.home_cache (key, data, updated_at)
    select 'section:' || s.key, coalesce(jsonb_agg(j order by ord), '[]'::jsonb), now()
    from (
      select jsonb_strip_nulls(jsonb_build_object(
               'id', y.id, 'slug', y.slug, 'title', y.title, 'category', y.cat_name, 'root', y.root_slug,
               'stores', to_jsonb(y.store_names), 'minPrice', y.min_price, 'maxPrice', y.max_price,
               'offerCount', y.offer_count, 'discountPct', y.discount_pct, 'imageUrl', y.image_url)) as j,
             row_number() over (order by y.pin desc, y.score desc) as ord
      from (
        select z.*, row_number() over (partition by z.category_id order by z.pin desc, z.score desc) as rn_cat
        from (
          select distinct on (left(public.norm(p.title), 28))
                 p.id, p.slug, p.title, p.category_id, p.store_names, p.min_price, p.max_price, p.offer_count,
                 p.discount_pct, p.image_url, c.name as cat_name, coalesce(rc.slug, c.slug) as root_slug,
                 ((p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re))) as pin,
                 coalesce(least(p.discount_pct, 70), 0)
                   + least(p.offer_count, 5) * 2
                   + case when p.attrs ? 'marca' then 10 else 0 end
                   + case when boost_re is not null and public.norm(p.title) ~ boost_re then 15 else 0 end
                   + case when p.store_names && s.boost_stores then 60 else 0 end as score
          from public.products p
          join public.categories c        on c.id = p.category_id
          left join public.categories rc  on rc.id = p.root_category_id
          where p.offer_count > 0
            and p.image_url is not null and p.image_url <> ''
            and (c.slug = any(s.categories) or rc.slug = any(s.categories) or (p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re)))
            and (cardinality(s.stores) = 0 or p.store_names && s.stores or (p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re)))
            and (s.min_price is null or p.min_price >= s.min_price or (p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re)))
            and (s.max_price is null or p.min_price <= s.max_price or (p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re)))
            and coalesce(p.discount_pct, 0) <= 85
            and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|generico|pomada|xarope|colirio)\M'
          order by left(public.norm(p.title), 28), ((p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re))) desc, p.discount_pct desc nulls last
        ) z
      ) y
      where y.pin or y.rn_cat <= s.per_category
      order by y.pin desc, y.score desc
      limit s.max_items
    ) t
    on conflict (key) do update set data = excluded.data, updated_at = now();
  end loop;

  -- Índice das vitrines dos botões (títulos e ordem)
  insert into public.home_cache (key, data, updated_at)
  select 'sections', coalesce(jsonb_agg(jsonb_build_object('key', key, 'title', title, 'subtitle', subtitle) order by position), '[]'::jsonb), now()
  from public.home_sections where active and in_chips
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_home_curation() from public, anon, authenticated;
grant  execute on function public.refresh_home_curation() to service_role;
