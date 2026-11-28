-- Seleção de "Ofertas em destaque" para a home:
--   - só produtos com imagem e desconto plausível (10% a 85%: acima disso costuma ser preço "de" irreal)
--   - sem medicamentos (comprimido, cápsula, genérico)
--   - sem categoria escolhida: no máximo 2 por categoria, para misturar a vitrine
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
      and public.norm(p.title) !~ '\m(comprimidos?|capsulas?|drageas?|generico|bula)\M'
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

create index if not exists products_featured_idx on public.products (category_id, discount_pct desc)
  where offer_count > 0 and discount_pct is not null;
