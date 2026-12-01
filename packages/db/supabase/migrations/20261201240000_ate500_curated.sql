-- =========================================================
-- Curadoria fina (pedido de 01/12/2026)
--  "Até R$ 500": só campeões de venda + fixados (sem preencher com sobras de categoria);
--    1 por tipo; Funko só Star Wars; tênis só de marca (Nike/Adidas); fone sem fio bom até R$ 150 (AIWA TWS);
--    fora: garrafa térmica, mochila, óculos com caixa de som, rasteira, air fryer de brinquedo.
--  GTA 5 fixado nas duas vitrines (aparece sozinho quando entrar no catálogo).
--  pin_terms agora casa palavras inteiras ("gta v" não pega "gta vi").
-- =========================================================
update public.home_sections set
  categories = '{tenis,fones,audio,smartwatches,cozinha-eletro,perfumes,cuidados-pessoais,hqs-mangas,literatura,colecionaveis,brinquedos,jogos-games,perifericos,acessorios-tv,acessorios-gamer,consoles,acessorios-celular}',
  pin_terms = '{perfume cebolinha,fone tws aiwa,gta v,grand theft auto v,gta 5}',
  hit_terms = array[
    '\m(gta|grand theft auto) (v|5)\M',
    '\m(air ?fryer|fritadeira (eletrica|sem oleo))',
    '\mjbl (go|flip|clip|tune|wave|vibe|endurance|live|charge)\M',
    '\mtenis (nike|adidas)\M',
    '\mfunko\M.*\mstar wars\M|\mstar wars\M.*\mfunko\M',
    '^(perfume|deo colonia|body splash)\M|\meau de (parfum|toilette)\M',
    '\m(echo (dot|pop|show)|fire tv stick|chromecast)\M',
    '\m(smartwatch|smart watch|amazfit|mi band|redmi watch|galaxy fit)\M',
    '\mlego\M',
    '\m(mouse|teclado|headset) gamer\M',
    '\m(secador de cabelo|chapinha|prancha (alisadora|de cabelo)|escova secadora)\M',
    '\m(escova (de dentes )?eletrica|oral-?b)\M',
    '\m(cafeteira|dolce gusto|nespresso)\M',
    '\m(liquidificador|batedeira|panela eletrica|sanduicheira)\M',
    '^box\M|\mharry potter\M',
    '\m(dualsense|controle (xbox|sem fio|ps5|ps4))\M',
    '\m(power ?bank|carregador portatil)\M',
    '\mkindle\M'
  ],
  exclude_terms = '{capa,capinha,pelicula,cabo,adaptador,refil,suporte,case,kit reposicao,tenis de mesa,danfoss,hermetico,filtro secador,compressor,calibre,lenco,sem perfume,peca,pecas,massinha,playdoh,play doh,play-doh,brinquedo,de brinquedo,magic gourmet,garrafa termica,copo termico,mochila,oculos,rasteira,base de carregamento}',
  per_category = 1, max_items = 16
where key = 'ate-500';

update public.home_sections set pin_terms = '{gta v,grand theft auto v,gta 5}' where key = 'tecnologia';

create or replace function public.refresh_home_curation() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '300s'
as $$
declare
  s record;
  boost_re text;
  pin_re   text;
  excl_re  text;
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
    -- "perfume cebolinha" → \mperfume\M.*\mcebolinha\M (palavras inteiras, nessa ordem: "gta v" não pega "gta vi")
    pin_re := case when cardinality(s.pin_terms) > 0 then
      '(' || array_to_string(array(select '\m' || replace(public.norm(t), ' ', '\M.*\m') || '\M' from unnest(s.pin_terms) t), '|') || ')' end;
    excl_re := case when cardinality(s.exclude_terms) > 0 then
      '\m(' || array_to_string(array(select public.norm(t) from unnest(s.exclude_terms) t), '|') || ')\M' end;
    insert into public.home_cache (key, data, updated_at)
    select 'section:' || s.key, coalesce(jsonb_agg(j order by ord), '[]'::jsonb), now()
    from (
      select jsonb_strip_nulls(jsonb_build_object(
               'id', y.id, 'slug', y.slug, 'title', y.title, 'category', y.cat_name, 'root', y.root_slug,
               'stores', to_jsonb(y.store_names), 'minPrice', y.min_price, 'maxPrice', y.max_price,
               'offerCount', y.offer_count, 'discountPct', y.discount_pct, 'imageUrl', y.image_url)) as j,
             row_number() over (order by y.pin desc, y.rn_cat, (y.hit_idx is null), y.hit_idx, y.score desc) as ord
      from (
        -- rodízio: por tipo campeão (hit_terms) quando houver, senão por categoria
        select z.*, row_number() over (partition by coalesce('h' || z.hit_idx, 'c' || z.category_id) order by z.pin desc, z.score desc) as rn_cat
        from (
          select distinct on (left(public.norm(p.title), 28))
                 p.id, p.slug, p.title, p.category_id, p.store_names, p.min_price, p.max_price, p.offer_count,
                 p.discount_pct, p.image_url, c.name as cat_name, coalesce(rc.slug, c.slug) as root_slug,
                 ((p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re))) as pin,
                 (select min(h.i) from unnest(s.hit_terms) with ordinality h(re, i) where public.norm(p.title) ~ h.re) as hit_idx,
                 -- com hit_terms: popularidade (nº de lojas) pesa mais e o desconto conta até 30
                 coalesce(least(p.discount_pct, case when cardinality(s.hit_terms) > 0 then 30 else 70 end), 0)
                   + least(p.offer_count, 6) * case when cardinality(s.hit_terms) > 0 then 8 else 2 end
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
            and (excl_re is null or public.norm(p.title) !~ excl_re)
            and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|generico|pomada|xarope|colirio)\M'
          order by left(public.norm(p.title), 28), ((p.id = any(s.pinned) or (pin_re is not null and public.norm(p.title) ~ pin_re))) desc, p.discount_pct desc nulls last
        ) z
      ) y
      where (y.pin or y.rn_cat <= s.per_category)
        -- com hit_terms: só campeões de venda e fixados (nada de sobra de categoria)
        and (cardinality(s.hit_terms) = 0 or y.pin or y.hit_idx is not null)
      order by y.pin desc, y.rn_cat, (y.hit_idx is null), y.hit_idx, y.score desc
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
