set statement_timeout = '240s';
-- Consoles: tampa, adaptador, jogo ("Game ..."), câmbio/pedais e acessórios saem (vão para Acessórios gamer/Jogos)
update public.categories set neg_keywords = neg_keywords || array['tampas?','adaptador(es)?','^games?','cambio','link','vr2?','oculos','camera','ssd','hd','memoria']
where slug = 'consoles' and not ('tampas?' = any(neg_keywords));
update public.categories set keywords = keywords || array['tampas?','adaptador','cambio','oculos vr','playstation vr2?','^game']
where slug = 'acessorios-gamer' and not ('cambio' = any(keywords));
update public.categories set keywords = keywords || array['^games? ']
where slug = 'jogos-games' and not ('^games? ' = any(keywords));

with alvo as materialized (
  select p.id, p.category_id, o.title, o.category_hint, o.store_id
  from public.products p
  join lateral (select o.title, o.category_hint, o.store_id from public.offers o where o.product_id = p.id order by o.price limit 1) o on true
  where p.offer_count > 0 and p.root_category_id = 3
), novo as materialized (
  select a.id, a.category_id old_id, public.classify_product(a.title, a.category_hint, a.store_id) cat from alvo a
)
update public.products p
set category_id = n.cat, root_category_id = coalesce(c.parent_id, c.id), updated_at = now()
from novo n
join public.categories c on c.id = n.cat
where p.id = n.id and n.cat is not null and n.cat is distinct from n.old_id
  and coalesce(c.parent_id, c.id) = 3;
