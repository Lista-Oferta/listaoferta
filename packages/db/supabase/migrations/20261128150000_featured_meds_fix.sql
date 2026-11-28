-- Vitrine: uma variação por produto + filtro de medicamentos (palavras e dosagens: 5mg, 8cps, 60 caps, 50000ui)
create or replace function public.compute_featured(p_category_slug text default null, p_limit int default 24)
returns jsonb
language sql stable
set search_path = public, extensions
as $$
  with base as (
    select distinct on (p.category_id, left(public.norm(p.title), 28))
           p.*, c.slug as cat_slug, c.name as cat_name
    from public.products p
    join public.categories c on c.id = p.category_id
    where p.offer_count > 0
      and p.image_url is not null and p.image_url <> ''
      and p.discount_pct between 10 and 85
      and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|drageas?|generico|bula|ampola|pomada|xarope|colirio|vitamina|suplemento vitaminico|solucao oral|suspensao oral)\M'
      and public.norm(p.title) !~ '[0-9] ?(mg|mcg|cps|caps|ui)\M'
      and (p_category_slug is null or c.slug = p_category_slug)
    order by p.category_id, left(public.norm(p.title), 28), p.discount_pct desc, p.offer_count desc
  ),
  candidates as (
    select b.*, row_number() over (partition by b.category_id order by b.discount_pct desc, b.offer_count desc, b.updated_at desc) as rn
    from base b
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'id', x.id, 'slug', x.slug, 'title', x.title, 'category', x.cat_name,
           'stores', to_jsonb(x.store_names), 'minPrice', x.min_price, 'maxPrice', x.max_price,
           'offerCount', x.offer_count, 'discountPct', x.discount_pct, 'imageUrl', x.image_url
         )) order by x.ord), '[]'::jsonb)
  from (
    select *, row_number() over (order by rn, discount_pct desc, offer_count desc) as ord
    from candidates
    where p_category_slug is not null or rn <= 2
    order by rn, discount_pct desc, offer_count desc
    limit least(greatest(coalesce(p_limit, 24), 1), 48)
  ) x
$$;

revoke execute on function public.compute_featured(text, int) from public, anon, authenticated;
select public.refresh_home_cache();
