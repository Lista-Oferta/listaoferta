-- Mais palavras de móvel e brinquedo que usam "vinho/whisky/champagne/conhaque" como cor
update public.categories
set neg_keywords = neg_keywords || array['cadeiras', 'puff', 'pufe', 'penteadeira', 'banqueta', 'banco', 'cabeceira', 'painel', 'gaveta', 'urso', 'pelucia', 'boneca', 'pomponzinho']
where slug = 'vinhos-e-destilados' and not ('puff' = any(neg_keywords));

update public.products p
set category_id = n.cat, root_category_id = coalesce(c.parent_id, c.id)
from (
  select p2.id, public.classify_product(p2.title, null, (select o.store_id from public.offers o where o.product_id = p2.id order by o.price limit 1)) cat
  from public.products p2
  where p2.root_category_id = (select id from public.categories where slug = 'vinhos-e-destilados')
) n
join public.categories c on c.id = n.cat
where p.id = n.id and n.cat is distinct from p.category_id;
