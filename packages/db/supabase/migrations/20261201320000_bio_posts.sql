-- "Link na bio": a página /bio do site lista os posts publicados pelo Studio (mais novos primeiro).
-- Função com só os campos necessários; as tabelas do Studio continuam fechadas (RLS sem políticas).
create or replace function public.bio_posts(p_limit int default 30)
returns table (
  id uuid,
  slug text,
  title text,
  image text,
  price text,
  old_price text,
  store text,
  published_at timestamptz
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
         p.published_at
  from public.studio_posts p
  where p.status = 'publicado' and p.published_at is not null and cardinality(p.images) > 0
  order by p.published_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;
revoke execute on function public.bio_posts(int) from public;
grant execute on function public.bio_posts(int) to anon, authenticated, service_role;
