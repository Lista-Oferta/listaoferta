-- refresh_gift_guide mais rápida: norm(title) uma vez por produto (CTE materialized) e uma regex única por ideia antes da prioridade.
create or replace function public.refresh_gift_guide(p_guide text default 'natal') returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '240s'
as $$
declare
  base_excl text[] := '{capa,capinha,pelicula,suporte para,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,meia,meias,cadarco,palmilha,pulseira para,apostila,garantia,ebook,e-book,audiobook}';
  out jsonb;
begin
  with ideas as materialized (
    select i.*,
           coalesce((select array_agg(st.name) from public.stores st where st.slug = any(i.store_slugs)), '{}') as names,
           '\m(' || array_to_string(array(select public.norm(t) from unnest(base_excl || i.exclude_terms) t), '|') || ')\M' as excl_re,
           '(' || array_to_string(i.hit_terms, ')|(') || ')' as any_re
    from public.gift_guide_ideas i
    where i.guide = p_guide and i.active
  ),
  prods as materialized (
    select p.id, p.slug, p.title, p.store_names, p.min_price, p.max_price, p.offer_count, p.discount_pct, p.image_url,
           p.attrs ? 'marca' as has_brand, c.name as cat_name, c.slug as cat_slug, coalesce(rc.slug, c.slug) as root_slug,
           public.norm(p.title) as nt
    from public.products p
    join public.categories c on c.id = p.category_id
    left join public.categories rc on rc.id = p.root_category_id
    where p.offer_count > 0 and p.min_price >= 20
      and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
      and coalesce(p.discount_pct, 0) <= 85
      and not c.blocked and not coalesce(rc.blocked, false)
  ),
  cand as (
    select i.key, i.max_items, x.*, h.hit_idx,
           coalesce(least(x.discount_pct, 30), 0) + least(x.offer_count, 6) * 8
             + case when cardinality(x.store_names) > 1 then 20 + least(cardinality(x.store_names), 5) * 4 else 0 end
             + case when x.has_brand then 10 else 0 end as score
    from ideas i
    join prods x on x.min_price between i.min_price and i.max_price
      and (cardinality(i.store_slugs) = 0 or x.store_names && i.names)
      and (cardinality(i.category_slugs) = 0 or x.cat_slug = any(i.category_slugs) or x.root_slug = any(i.category_slugs))
      and x.nt ~ i.any_re and x.nt !~ i.excl_re
    cross join lateral (select min(t.n) as hit_idx from unnest(i.hit_terms) with ordinality t(re, n) where x.nt ~ t.re) h
    where h.hit_idx is not null
  ),
  dedup as (
    select distinct on (key, left(nt, 28)) * from cand order by key, left(nt, 28), score desc
  ),
  ranked as (
    select d.*,
           row_number() over (partition by key, hit_idx order by score desc) as rn_hit,
           row_number() over (partition by key, case when cardinality(store_names) = 1 then store_names[1] else 'multi:' || id::text end order by score desc) as rn_store
    from dedup d
  ),
  pick as (
    select r.*, row_number() over (partition by key order by (rn_store > 2), rn_hit, hit_idx, score desc) as ord
    from ranked r
  )
  select jsonb_build_object('updatedAt', now(), 'ideas', coalesce(jsonb_agg(jsonb_build_object(
           'key', i.key, 'persona', i.persona, 'label', i.label, 'emoji', i.emoji, 'alcohol', i.alcohol,
           'products', coalesce((
             select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                      'id', k.id, 'slug', k.slug, 'title', k.title, 'category', k.cat_name, 'root', k.root_slug,
                      'stores', to_jsonb(k.store_names), 'minPrice', k.min_price, 'maxPrice', k.max_price,
                      'offerCount', k.offer_count, 'discountPct', k.discount_pct, 'imageUrl', k.image_url)) order by k.ord)
             from pick k where k.key = i.key and k.ord <= i.max_items), '[]'::jsonb))
         order by i.position), '[]'::jsonb))
    into out
  from ideas i;

  insert into public.home_cache (key, data, updated_at) values ('guide:' || p_guide, out, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_gift_guide(text) from public, anon, authenticated;
grant execute on function public.refresh_gift_guide(text) to service_role;
