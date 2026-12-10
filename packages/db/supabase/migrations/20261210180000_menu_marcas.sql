-- Menu: categoria bloqueada (Mercado e Bebidas) não aparece nem com contagem antiga.
create or replace function public.category_counts() returns table (
  id bigint, parent_id bigint, slug text, path text, name text, image_url text, description text, sort_order int, products bigint
)
language sql stable
set search_path = public, extensions
as $$
  select c.id, c.parent_id, c.slug, c.path, c.name, coalesce(c.image_url, p.image_url), c.description, c.sort_order,
         c.product_count::bigint
  from public.categories c
  left join public.categories p on p.id = c.parent_id
  where not c.blocked and not coalesce(p.blocked, false)
  order by c.sort_order
$$;

-- Carrefour sem produtos (catálogo de mercado; os cupons continuam). A limpeza tira o que já existe.
update public.stores set max_products = 0 where slug = 'carrefour';

-- Cor das marcas em destaque (menu "Marcas" e topo da página da loja), só onde não havia
update public.stores s set brand_color = v.color
from (values
  ('kabum', '#0b4ea2'), ('adidas', '#000000'), ('centauro', '#d71920'), ('dafiti', '#1a1a1a'),
  ('fastshop', '#e30613'), ('motorola', '#0c0c0c'), ('natura', '#f08a00'), ('oboticario', '#005a3c'),
  ('eudora', '#4b1f7a'), ('perfumaria-sumire', '#c2185b')
) as v(slug, color)
where s.slug = v.slug and s.brand_color is null;
