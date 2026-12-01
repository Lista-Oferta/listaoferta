-- Fotos da KaBuM: o servidor da loja bloqueia uso externo (403). Usa a cópia hospedada pela Awin.
update public.products p set image_url = o.image_url
from public.offers o
join public.stores s on s.id = o.store_id
where s.slug = 'kabum' and o.product_id = p.id
  and o.image_url like 'https://images%.productserve.com/%'
  and (p.image_url is null or p.image_url like '%kabum.com.br%');
