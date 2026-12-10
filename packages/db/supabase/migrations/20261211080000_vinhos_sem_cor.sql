-- "Vinho" e "whisky" também são nomes de cor (moletom vinho, sofá veludo vinho, bota whisky, óculos preto/vinho):
-- esses produtos caíam em Vinhos e Destilados. Palavras de roupa, móvel, óculos e maquiagem tiram da categoria.
update public.categories
set neg_keywords = neg_keywords || array[
  'moletom', 'blusao', 'blusa', 'vestido', 'bandana', 'sueter', 'casaco', 'jaqueta', 'calca', 'saia', 'camisa',
  'bota', 'sapato', 'sapatilha', 'tenis', 'sandalia', 'bolsa', 'carteira', 'mochila', 'cinto',
  'sofa', 'sofa-cama', 'poltrona', 'aparador', 'cadeira', 'estante', 'cama', 'beteira', 'veludo', 'suede', 'almofada', 'tapete', 'cortina',
  'oculos', 'armacao', 'lente', 'balm', 'labial', 'gloss', 'blush', 'sombra',
  'kit para vinho', 'fabrica pet', 'pet', 'coleira', 'peitoral'
]
where slug = 'vinhos-e-destilados' and not ('moletom' = any(neg_keywords));

-- eÓtica só vende óculos: tudo dela vai para acessórios de moda
insert into public.store_category_hints (store_key, category_id, weight, exclusive)
select public.norm_key(s.name), c.id, 12, true
from public.stores s, public.categories c
where s.slug = 'eotica' and c.path = 'moda/acessorios-moda'
on conflict do nothing;

-- Reclassifica o que estava em Vinhos e Destilados (pela loja de cada produto)
update public.products p
set category_id = n.cat, root_category_id = coalesce(c.parent_id, c.id)
from (
  select p2.id, public.classify_product(p2.title, null, (select o.store_id from public.offers o where o.product_id = p2.id order by o.price limit 1)) cat
  from public.products p2
  where p2.root_category_id = (select id from public.categories where slug = 'vinhos-e-destilados')
) n
join public.categories c on c.id = n.cat
where p.id = n.id and n.cat is distinct from p.category_id;
