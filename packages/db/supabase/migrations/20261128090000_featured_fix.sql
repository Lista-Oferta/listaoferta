-- Corrige o filtro de medicamentos da vitrine (também por dosagem: 5mg, 10 mg/ml)
-- e remove palavras ambíguas das categorias.

create or replace function public.featured_products(p_category_slug text default null, p_limit int default 12)
returns jsonb
language sql stable
set search_path = public, extensions
as $$
  with candidates as (
    select p.*, c.slug as cat_slug, c.name as cat_name,
           row_number() over (partition by p.category_id order by p.discount_pct desc, p.offer_count desc, p.updated_at desc) as rn
    from public.products p
    join public.categories c on c.id = p.category_id
    where p.offer_count > 0
      and p.image_url is not null and p.image_url <> ''
      and p.discount_pct between 10 and 85
      and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|drageas?|generico|bula|ampola|pomada|xarope|colirio|solucao oral|suspensao oral)\M'
      and public.norm(p.title) !~ '[0-9] ?mg'
      and (p_category_slug is null or c.slug = p_category_slug)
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
    limit least(greatest(coalesce(p_limit, 12), 1), 48)
  ) x
$$;

grant execute on function public.featured_products(text, int) to anon, authenticated, service_role;

-- "manga" (manga longa), "box" (cama box), "romance" (nome de coleção) geravam falsos Livros
update public.categories
set keywords = array(select k from unnest(keywords) k where k not in ('manga', 'box', 'romance', 'hq'))
where slug = 'livros';
