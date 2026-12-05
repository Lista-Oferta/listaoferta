-- /bio e /links: o post "comparar modelos" precisa levar a TODOS os modelos da arte (não só ao principal).
-- bio_posts passa a devolver o tipo do post e, no comparar modelos, a lista curta de modelos (slug, nome, preço, loja).
drop function if exists public.bio_posts(int);
create function public.bio_posts(p_limit int default 30)
returns table (
  id uuid,
  slug text,
  title text,
  image text,
  price text,
  old_price text,
  store text,
  published_at timestamptz,
  kind text,
  models jsonb
)
language sql stable security definer
set search_path = public
as $$
  select p.id,
         p.product_ref,
         coalesce(nullif(p.copy->>'subheadline', ''), p.product->>'title'),
         p.images[1],
         p.copy->>'price',
         nullif(p.copy->>'oldPrice', ''),
         p.product->'store'->>'name',
         p.published_at,
         coalesce(p.kind, 'oferta'),
         case when p.kind = 'comparar-modelos' then (
           select jsonb_agg(jsonb_build_object('slug', m->>'slug', 'name', coalesce(nullif(m->>'name', ''), m->>'title'),
                                               'price', (m->>'price')::numeric, 'store', m->>'store'))
           from jsonb_array_elements(coalesce(p.extra->'models', '[]'::jsonb)) m
         ) end
  from public.studio_posts p
  where p.status = 'publicado' and p.published_at is not null and cardinality(p.images) > 0
  order by p.published_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;
revoke execute on function public.bio_posts(int) from public;
grant execute on function public.bio_posts(int) to anon, authenticated, service_role;
