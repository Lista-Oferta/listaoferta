-- =========================================================
-- 1) Menos gravação no disco (plano gratuito: Disk IO e 500 MB)
--    Antes: cada importação regravava as 130 mil ofertas e, pelo gatilho, reescrevia o produto
--    (com ~20 índices) mesmo sem nada mudar. Isso gerou ~300 MB de espaço morto e esgotou o IO.
-- =========================================================

-- Só grava o produto se os números mudaram de fato
create or replace function public.refresh_product_stats(p_id uuid) returns void
language sql as $$
  update public.products p set
    min_price    = s.min_price,
    max_price    = s.max_price,
    offer_count  = s.cnt,
    store_names  = s.stores,
    discount_pct = s.disc
  from (
    select
      min(o.price) as min_price,
      max(o.price) as max_price,
      count(*)::int as cnt,
      coalesce(array_agg(distinct st.name) filter (where st.name is not null), '{}') as stores,
      max(case when o.list_price > o.price
               then round((1 - o.price / o.list_price) * 100, 1) end) as disc
    from public.offers o
    left join public.stores st on st.id = o.store_id
    where o.product_id = p_id and o.in_stock
  ) s
  where p.id = p_id
    and (p.min_price, p.max_price, p.offer_count, p.store_names, p.discount_pct)
        is distinct from (s.min_price, s.max_price, s.cnt, s.stores, s.disc);
$$;

-- O gatilho das ofertas só roda quando muda algo que afeta o produto
drop trigger if exists offers_product_stats on public.offers;
drop trigger if exists offers_product_stats_upd on public.offers;
create trigger offers_product_stats
  after insert or delete on public.offers
  for each row execute function public.offers_refresh_product();
create trigger offers_product_stats_upd
  after update on public.offers
  for each row
  when ((old.price, old.list_price, old.in_stock, old.product_id, old.store_id)
        is distinct from (new.price, new.list_price, new.in_stock, new.product_id, new.store_id))
  execute function public.offers_refresh_product();

-- Espaço livre em cada página: permite atualizar a oferta no lugar (HOT), sem mexer nos índices
alter table public.offers   set (fillfactor = 85);
alter table public.products set (fillfactor = 90);

-- =========================================================
-- 2) Vitrines por loja (KaBuM! como parceira principal de tecnologia)
--    stores:       só produtos dessas lojas
--    boost_stores: produtos dessas lojas sobem na vitrine
--    in_chips:     false = vitrine própria (não aparece nos botões de "Ofertas em destaque")
-- =========================================================
alter table public.home_sections add column if not exists stores       text[]  not null default '{}';
alter table public.home_sections add column if not exists boost_stores text[]  not null default '{}';
alter table public.home_sections add column if not exists in_chips     boolean not null default true;

insert into public.home_sections (key, title, subtitle, position, categories, boost, stores, in_chips, min_price, max_price, per_category, max_items)
values ('kabum', 'KaBuM!: tecnologia com o melhor preço', 'Notebooks, PCs, placas de vídeo, monitores, games e celulares',
        0, '{informatica,celulares,games,tv-audio}', '{notebook,rtx,ryzen,ssd,monitor,headset,mouse,teclado,placa de video,processador}',
        '{Kabum}', false, 50, null, 12, 48)
on conflict (key) do update set
  title = excluded.title, subtitle = excluded.subtitle, categories = excluded.categories, boost = excluded.boost,
  stores = excluded.stores, in_chips = excluded.in_chips, per_category = excluded.per_category, max_items = excluded.max_items;

update public.home_sections set boost_stores = '{Kabum}' where key = 'tecnologia';

-- Mesma rotina, com os filtros de loja, a categoria principal no JSON e sem regravar notas iguais
create or replace function public.refresh_home_curation() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '300s'
as $$
declare
  s record;
  boost_re text;
begin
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
      where c.is_active and (c.expires_at is null or c.expires_at > now()) and st.tier > 0 and c.score is not null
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
    where st.tier > 0 and st.logo_url is not null
    order by st.tier desc, agg.top_score desc
    limit 12
  ) t
  on conflict (key) do update set data = excluded.data, updated_at = now();

  -- Vitrines
  for s in select * from public.home_sections where active order by position loop
    boost_re := case when cardinality(s.boost) > 0 then '\m(' || array_to_string(s.boost, '|') || ')\M' end;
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
                 (p.id = any(s.pinned)) as pin,
                 coalesce(least(p.discount_pct, 70), 0)
                   + least(p.offer_count, 5) * 2
                   + case when p.attrs ? 'marca' then 10 else 0 end
                   + case when boost_re is not null and public.norm(p.title) ~ boost_re then 15 else 0 end
                   + case when p.store_names && s.boost_stores then 25 else 0 end as score
          from public.products p
          join public.categories c        on c.id = p.category_id
          left join public.categories rc  on rc.id = p.root_category_id
          where p.offer_count > 0
            and p.image_url is not null and p.image_url <> ''
            and (c.slug = any(s.categories) or rc.slug = any(s.categories) or p.id = any(s.pinned))
            and (cardinality(s.stores) = 0 or p.store_names && s.stores or p.id = any(s.pinned))
            and (s.min_price is null or p.min_price >= s.min_price or p.id = any(s.pinned))
            and (s.max_price is null or p.min_price <= s.max_price or p.id = any(s.pinned))
            and coalesce(p.discount_pct, 0) <= 85
            and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|generico|pomada|xarope|colirio)\M'
          order by left(public.norm(p.title), 28), (p.id = any(s.pinned)) desc, p.discount_pct desc nulls last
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
