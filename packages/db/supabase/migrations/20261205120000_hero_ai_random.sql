-- Topo ("Ofertas do momento"): sem o perfume do Cebolinha (ele continua nos "Destaques do dia" e na "Até R$ 500").
-- As 3 vagas vêm da curadoria da IA (1: achado barato, 2: caro, 3: médio) e, a cada atualização (2 h),
-- sorteiam entre os 3 primeiros ainda ativos da lista da vaga. Sem IA, valem as regras fixas abaixo.
update public.home_hero set
  label = 'Achado até R$ 400',
  title_re = '^(perfume|fone|boneco funko|livro|smartwatch|caixa de som)\M',
  fallback_re = '^(perfume|fone)\M',
  categories = '{}', min_price = 60, max_price = 400,
  exclude_re = '\m(infantil|kids|bebe|amostra|refil)\M',
  stores = '{}'
where position = 1;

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
    -- escolha da IA: sorteio entre os 3 primeiros válidos da lista da vaga
    select doc into pick from (
      select jsonb_strip_nulls(jsonb_build_object(
               'id', p.id, 'slug', p.slug, 'title', p.title, 'category', c.name,
               'stores', to_jsonb(p.store_names), 'minPrice', p.min_price, 'maxPrice', p.max_price,
               'offerCount', p.offer_count, 'discountPct', p.discount_pct, 'imageUrl', p.image_url)) as doc
      from public.home_ai_picks a
      join public.products p on p.id = a.product_id
      join public.categories c on c.id = p.category_id
      where a.kind = 'hero' and a.slot = h.position and a.day >= current_date - 2
        and p.offer_count > 0 and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
        and not exists (select 1 from jsonb_array_elements(out) e where e->>'id' = p.id::text)
      order by a.rank
      limit 3
    ) top3
    order by random()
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
