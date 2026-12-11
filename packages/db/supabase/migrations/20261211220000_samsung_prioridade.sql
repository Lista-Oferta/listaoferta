-- Lojas foco novas (11/12/2026): Samsung (prioridade total), OPPO, JBL, ASICS e Beleza na Web.
--  1. nome certo da Beleza na Web (a Awin manda em maiúsculas; o importador já corrige daqui em diante);
--  2. vitrines ocultas marca-{slug} das novas (alimentam o "Compre pela marca", o botão "Por marca" e /loja/{slug});
--  3. personas (reserva dos "Destaques do dia") só com produtos das lojas foco;
--  4. home_ai_picks ganha a lista "samsung" e refresh_home_ai garante 1 produto Samsung nos "Destaques do dia".

update public.stores set name = 'Beleza na Web' where slug = 'beleza-na-web' and name <> 'Beleza na Web';

-- 2. vitrines das marcas novas
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'marca-' || v.slug, v.title, null, v.pos, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       v.names, '{}', v.minp, null, 12, 4, v.hits,
       '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,tampa,meia,meias,cadarco,palmilha,amostra,miniatura,gift card,cartao presente,sacola,embalagem}'::text[] || v.excl
from (values
  ('samsung', 'Samsung', 200, 200, array['Samsung'],
   array['\mgalaxy s\d', '\mgalaxy z\M', '\m(smart tv|tv)\M.*\m(neo qled|qled|oled|crystal|uhd)\M', '\mgalaxy a\d', '\mgalaxy (buds|watch)', '\mgalaxy tab\M', '\m(geladeira|refrigerador|lava e seca|lavadora)\M', '\m(monitor|odyssey|soundbar)\M'],
   '{carregador,fonte,controle remoto,pulseira,filtro}'::text[]),
  ('jbl', 'JBL', 231, 150, array['JBL'],
   array['\m(partybox|boombox)\M', '\mcaixa de som\M.*\m(charge|flip|xtreme)\M', '\mfone\M.*\m(tour|live)\M', '\mfone\M.*\mtune\M', '\m(soundbar|bar)\M', '\mcaixa de som\M.*\m(go|clip)\M', '\mquantum\M'],
   '{cabo,carregador,estojo,ponteira,almofada}'::text[]),
  ('asics', 'ASICS', 232, 250, array['ASICS', 'Asics'],
   array['^tenis\M.*\m(nimbus|kayano|novablast|superblast|metaspeed)\M', '^tenis\M.*\m(cumulus|gt-2000|gt 2000|magic speed)\M', '^tenis\M.*\m(gel|japan|quantum)\M', '^tenis\M', '\m(jaqueta|camiseta|bermuda)\M'],
   '{infantil,kids,juvenil,bebe,chinelo,sandalia}'::text[]),
  ('beleza-na-web', 'Beleza na Web', 233, 80, array['Beleza na Web', 'BELEZA NA WEB'],
   array['\mperfume\M.*\m(eau de parfum|edp|eau de toilette|edt)\M', '\m(secador|chapinha|prancha|escova secadora|modelador)\M', '\m(kerastase|wella|loreal professionnel|redken|truss|braé|brae)\M', '\m(kit|presente)\M', '\m(base|batom|paleta|mascara de cilios)\M', '\m(serum|protetor solar|hidratante)\M'],
   '{amostra,miniatura,refil,touca,pente}'::text[])
) as v(slug, title, pos, minp, names, hits, excl)
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_items = excluded.max_items, per_category = excluded.per_category,
  hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms, position = excluded.position;

-- OPPO: tipos mais desejados primeiro (Reno e Find, depois linha A e fones Enco)
update public.home_sections
set hit_terms = array['\m(reno|find)\s?\d', '\m(smartphone|celular)\M.*\mreno\M', '\m(smartphone|celular)\M', '\moppo a\d', '\m(enco|fone)\M', '\m(watch|relogio)\M'],
    exclude_terms = exclude_terms || '{carregador,cabo,capa,case,pelicula}'::text[]
where key = 'marca-oppo';

-- 3. reserva dos "Destaques do dia" (persona-*) só com as lojas foco (packages/db/taxonomy/lojas-foco.json)
update public.home_sections s
set stores = (select array_agg(st.name order by st.name) from public.stores st where st.slug in (
  'samsung','oppo','kabum','adidas','centauro','fastshop','motorola','consul','friopecas','dafiti','c-a','natura','oboticario',
  'eudora','perfumaria-sumire','livrarias-curitiba','funko','giuliana-flores','lego','olympikus','jbl','asics','beleza-na-web',
  'cobasi','lenovo-rakuten','mobly-awin'))
where s.key like 'persona-%';

-- 4. lista "samsung" da curadoria com IA
alter table public.home_ai_picks drop constraint if exists home_ai_picks_kind_check;
alter table public.home_ai_picks add constraint home_ai_picks_kind_check check (kind in ('hero', 'destaques', 'samsung'));

create or replace function public.refresh_home_ai() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '60s'
as $$
declare
  out jsonb;
  ceb jsonb;
  sam jsonb;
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

  -- regra do dono: pelo menos 1 produto Samsung nos "Destaques do dia" (prioridade total, 11/12/2026).
  -- Sem nenhum entre os escolhidos: o 1º ativo da lista "samsung" da IA; sem ela, o Samsung mais desejado do catálogo.
  if out is not null and not exists (
    select 1 from jsonb_array_elements(out) e
    where public.norm(e->>'title') ~ '\msamsung\M|\mgalaxy (s|z|a|m|tab|watch|buds|book|fit)' or (e->'stores') ? 'Samsung'
  ) then
    select jsonb_strip_nulls(jsonb_build_object(
             'id', p.id, 'slug', p.slug, 'title', p.title, 'category', c.name,
             'stores', to_jsonb(p.store_names), 'minPrice', p.min_price, 'maxPrice', p.max_price,
             'offerCount', p.offer_count, 'discountPct', p.discount_pct, 'imageUrl', p.image_url))
      into sam
    from public.home_ai_picks a
    join public.products p on p.id = a.product_id
    join public.categories c on c.id = p.category_id
    where a.kind = 'samsung' and a.day >= current_date - 2
      and p.offer_count > 0 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
    order by a.rank
    limit 1;
    if sam is null then
      select jsonb_strip_nulls(jsonb_build_object(
               'id', p.id, 'slug', p.slug, 'title', p.title, 'category', c.name,
               'stores', to_jsonb(p.store_names), 'minPrice', p.min_price, 'maxPrice', p.max_price,
               'offerCount', p.offer_count, 'discountPct', p.discount_pct, 'imageUrl', p.image_url))
        into sam
      from public.products p
      join public.categories c on c.id = p.category_id
      where p.offer_count > 0 and p.min_price >= 300 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
        and ('Samsung' = any(p.store_names) or public.norm(p.title) ~ '\mgalaxy (s|z|a|tab|watch|buds)')
        and public.norm(p.title) ~ '^(smartphone|celular|smart tv|tv|tablet|fone|relogio|smartwatch|galaxy)'
      order by ('Samsung' = any(p.store_names)) desc, least(p.offer_count, 6) desc, p.discount_pct desc nulls last
      limit 1;
    end if;
    if sam is not null then
      out := jsonb_build_array(sam) || out;
    end if;
  end if;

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

-- 5. ASICS e Olympikus vinham com 1 linha por tamanho/cor no feed ("... - Preto - tam: G", "Tênis X 34 Azul"):
--    ASICS lotou os 10 mil com ~1,1 mil modelos; Olympikus, 2 mil com ~480. O agrupador (VariantCollector) agora junta
--    pelo título sem tamanho/cor; apagamos as linhas repetidas e a próxima importação traz 1 oferta por modelo.
update public.stores set max_products = 3000 where slug = 'asics';
select public.offers_bulk_delete(array(
  select o.id from public.offers o join public.stores s on s.id = o.store_id where s.slug in ('asics', 'olympikus')
));
