-- Sitemap: uma chamada devolve um arquivo inteiro de produtos (sem o limite de 1000 linhas da API).
create or replace function public.sitemap_products(p_page int default 1, p_size int default 20000)
returns jsonb
language sql stable
as $$
  select coalesce(jsonb_agg(jsonb_build_array(slug, to_char(updated_at, 'YYYY-MM-DD')) order by id), '[]'::jsonb)
  from (
    select id, slug, updated_at
    from public.products
    where offer_count > 0
    order by id
    offset (greatest(p_page, 1) - 1) * least(p_size, 20000)
    limit least(p_size, 20000)
  ) s
$$;

create or replace function public.sitemap_product_count() returns bigint
language sql stable
as $$ select count(*) from public.products where offer_count > 0 $$;

grant execute on function public.sitemap_products(int, int)   to anon, authenticated, service_role;
grant execute on function public.sitemap_product_count()      to anon, authenticated, service_role;
