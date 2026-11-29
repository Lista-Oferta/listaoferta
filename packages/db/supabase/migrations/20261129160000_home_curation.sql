-- =========================================================
-- Curadoria da home:
--   - stores.tier (3 = grande/renomada, 2 = conhecida, 1 = comum, 0 = fora da home), cor da marca e tipo de logo
--   - coupons.score: nota de qualidade (desconto real, compra mínima, peso da loja, tem código)
--   - home_sections: vitrines editáveis (Supabase → Table Editor) com produtos fixáveis (pinned)
--   - refresh_home_curation(): cupons da home (1 por loja), lojas em destaque e vitrines → home_cache
-- =========================================================

alter table public.stores  add column if not exists tier int not null default 1;
alter table public.stores  add column if not exists brand_color text;
alter table public.stores  add column if not exists logo_mode text;  -- transparent | white | solid
alter table public.coupons add column if not exists score numeric;

-- Lojas grandes e renomadas (as que entrarem pelas redes já ganham destaque)
update public.stores set tier = 3 where public.norm_key(name) in (
  'adidas','nike','puma','samsung','motorola','xiaomi brasil','apple','lenovo','dell','acer','lg','philips','walita','electrolux',
  'brastemp','consul','kabum','kabum!','fastshop','fast shop','carrefour','centauro','netshoes','dafiti','natura','o boticario',
  'boticario','eudora','avon','sephora','beleza na web','magalu','magazine luiza','amazon','mercado livre','americanas','casas bahia',
  'ponto','extra','shopee','aliexpress','decathlon','renner','lojas renner','c&a','riachuelo','leroy merlin','petz','cobasi','drogasil',
  'droga raia','pague menos','malwee','hering','arezzo','schutz','vivara','pandora','under armour','asics','mizuno','olympikus','havaianas',
  'tramontina','mondial','britania','philco','multilaser','positivo','intelbras','dyson','irobot','jbl','sony','tcl','midea','nespresso',
  'evino','wine','grand cru','livraria da travessa','saraiva','estante virtual','submarino','shoptime','webcontinental','polishop',
  'mobly','madeira madeira','tok&stok','etna','camicado','loccitane','mac cosmeticos','clinique','estee lauder','jo malone','granado'
);
update public.stores set tier = 2 where tier = 1 and public.norm_key(name) in (
  'morena rosa','up kids','livrarias curitiba','iodice','colorstone','brinox','coza','soulier','lauri esporte','kidy calcados','rovitex',
  'drogasmil','drogaria rosario','moveis carraro','kappesberg','multimoveis','toymania','candide','funko','shopinfo','pcyes','amakha paris',
  'aeropostale brasil','camisaria colombo','esbelt','liquido','maria valentina','zinco','casa das aliancas','oticas foto paulo','moto br',
  'clovis calcados','carraro','nutribullet','hunter fan','atlas','dako','gazin','angeloni','catran','sofa na caixa','continental brasil'
);

-- ---------- Nota dos cupons ----------
create or replace function public.coupon_min_purchase(p_title text, p_description text, p_min numeric) returns numeric
language sql immutable
as $$
  select coalesce(p_min, nullif(replace(replace(substring(lower(coalesce(p_title, '') || ' ' || coalesce(p_description, ''))
         from 'acima de r\$ ?([0-9][0-9.]*)(,[0-9]{2})?'), '.', ''), ',', ''), '')::numeric)
$$;

create or replace function public.coupon_score(p_type public.discount_type, p_value numeric, p_title text, p_description text,
                                                p_min numeric, p_code text, p_tier int) returns numeric
language sql immutable
as $$
  with m as (select public.coupon_min_purchase(p_title, p_description, p_min) as minp)
  select
      (case p_type
         when 'percent' then least(coalesce(p_value, 0), 40)
         when 'fixed' then case when m.minp > 0 then least(40, coalesce(p_value, 0) / m.minp * 100) else least(25, coalesce(p_value, 0) / 5) end
         when 'free_shipping' then 8
         else 6 end)
    + coalesce(p_tier, 1) * 12
    + case when coalesce(p_code, '') <> '' then 4 else 0 end
    - case when m.minp > 1000 then 15 when m.minp > 400 then 6 else 0 end
    - case when lower(coalesce(p_title, '')) ~ 'primeira compra' then 3 else 0 end
    - case when coalesce(p_tier, 1) = 0 then 100 else 0 end
  from m
$$;

-- ---------- Vitrines editáveis ----------
create table if not exists public.home_sections (
  key          text primary key,
  title        text not null,
  subtitle     text,
  position     int not null default 0,
  active       boolean not null default true,
  categories   text[] not null default '{}',   -- slugs (principal ou subcategoria)
  boost        text[] not null default '{}',   -- palavras que dão destaque (ex.: air fryer)
  min_price    numeric,
  max_price    numeric,
  per_category int not null default 3,
  max_items    int not null default 12,
  pinned       uuid[] not null default '{}'    -- produtos fixados no topo (ids)
);
alter table public.home_sections enable row level security;
drop policy if exists "public read" on public.home_sections;
create policy "public read" on public.home_sections for select using (true);

insert into public.home_sections (key, title, subtitle, position, categories, boost, min_price, max_price, per_category, max_items) values
  ('ate-500', 'Até R$ 500: os mais desejados', 'Air fryer, tênis, perfumes, livros e mais',
   1, '{cozinha-eletro,tenis,casacos,perfumes,hqs-mangas,literatura,colecionaveis,brinquedos,fones,cama-mesa-banho,pele-corpo,cabelos,acessorios-moda}',
   '{air ?fryer,fritadeira,perfume,funko,lego,edredom,jaqueta,moletom,tenis,box}', 50, 500, 2, 16),
  ('tecnologia', 'Tecnologia em destaque', 'PCs, monitores, fones e eletrônicos com desconto',
   2, '{informatica,celulares,tv-audio,games,smartwatches,eletroportateis}', '{pc gamer,rtx,ryzen,smart ?tv,fone}', 100, null, 4, 12),
  ('moda', 'Moda e calçados', 'Casacos, tênis e vestidos com bom desconto',
   3, '{casacos,tenis,vestidos-macacoes,blusas-camisetas,acessorios-moda,botas,sandalias-chinelos}', '{jaqueta,couro,tenis,vestido}', 60, 900, 3, 12),
  ('casa', 'Casa e cozinha', 'Eletro, cama, mesa e banho e móveis',
   4, '{cozinha-eletro,cozinha-utilidades,cama-mesa-banho,moveis,ar-ventilacao,geladeiras}', '{air ?fryer,edredom,panela,jogo de cama}', 50, 5000, 3, 12),
  ('livros', 'Livros e HQs', 'Lançamentos, boxes e quadrinhos',
   5, '{livros}', '{box,edicao especial,capa dura}', 20, 400, 6, 12)
on conflict (key) do nothing;

-- ---------- Cálculo ----------
create or replace function public.refresh_home_curation() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '300s'
as $$
declare
  s record;
  boost_re text;
begin
  -- Nota de todos os cupons ativos
  update public.coupons c
  set score = public.coupon_score(c.discount_type, c.discount_value, c.title, c.description, c.min_purchase, c.code, st.tier)
  from public.stores st
  where st.id = c.store_id and c.is_active;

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
               'id', y.id, 'slug', y.slug, 'title', y.title, 'category', y.cat_name,
               'stores', to_jsonb(y.store_names), 'minPrice', y.min_price, 'maxPrice', y.max_price,
               'offerCount', y.offer_count, 'discountPct', y.discount_pct, 'imageUrl', y.image_url)) as j,
             row_number() over (order by y.pin desc, y.score desc) as ord
      from (
        select z.*, row_number() over (partition by z.category_id order by z.pin desc, z.score desc) as rn_cat
        from (
          select distinct on (left(public.norm(p.title), 28))
                 p.id, p.slug, p.title, p.category_id, p.store_names, p.min_price, p.max_price, p.offer_count,
                 p.discount_pct, p.image_url, c.name as cat_name,
                 (p.id = any(s.pinned)) as pin,
                 coalesce(least(p.discount_pct, 70), 0)
                   + least(p.offer_count, 5) * 2
                   + case when p.attrs ? 'marca' then 10 else 0 end
                   + case when boost_re is not null and public.norm(p.title) ~ boost_re then 15 else 0 end as score
          from public.products p
          join public.categories c        on c.id = p.category_id
          left join public.categories rc  on rc.id = p.root_category_id
          where p.offer_count > 0
            and p.image_url is not null and p.image_url <> ''
            and (c.slug = any(s.categories) or rc.slug = any(s.categories) or p.id = any(s.pinned))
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

  -- Índice das vitrines (títulos e ordem)
  insert into public.home_cache (key, data, updated_at)
  select 'sections', coalesce(jsonb_agg(jsonb_build_object('key', key, 'title', title, 'subtitle', subtitle) order by position), '[]'::jsonb), now()
  from public.home_sections where active
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;

revoke execute on function public.refresh_home_curation() from public, anon, authenticated;
grant  execute on function public.refresh_home_curation() to service_role;

-- Roda junto com o cache da home (a cada 30 min)
select cron.unschedule(jobid) from cron.job where jobname = 'refresh-home-curation';
select cron.schedule('refresh-home-curation', '5,35 * * * *', 'select public.refresh_home_curation()');
