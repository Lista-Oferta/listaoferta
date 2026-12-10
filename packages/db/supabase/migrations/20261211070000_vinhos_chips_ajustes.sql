-- 1. Pistola de água "controle gamer" (Giuliana Flores) não é acessório gamer
update public.categories
set neg_keywords = neg_keywords || array['pistola', 'lancador', 'hora da disputa', 'arminha']
where path = 'games/acessorios-gamer' and not ('pistola' = any(neg_keywords));

update public.products p
set category_id = c.id, root_category_id = coalesce(c.parent_id, c.id)
from public.categories c
where p.title ilike '%Pistola Ar Hora Da Disputa%'
  and c.id = coalesce(public.category_for_title(p.title), (select id from public.categories where path = 'bebes-brinquedos/brinquedos'));

-- 2. Tênis adidas Japan W da Dafiti com "De" inflado (R$ 899,99 por R$ 329,99, -63%): a loja não abre a página;
--    sem preço "De" confiável, o card mostra só o preço (sem selo de desconto)
update public.offers o set list_price = null
from public.products p
where p.id = o.product_id and p.title ilike '%Feminino Adidas Originals Japan W%' and o.list_price >= o.price * 2.4;

-- 3. Vinhos e Destilados no botão "Por categoria" da home (só bebida de presente, R$ 40+)
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
values ('vinhos-presente', 'Vinhos e destilados para presentear', 'Vinhos, espumantes, whisky e cachaças com o menor preço entre as lojas', 95, true, true,
  array['vinhos-e-destilados'], '{}', '{}', 40, null, 16, 16,
  array['\mespumante\M', '\mvinho\M.*\m(tinto|reserva|malbec|cabernet|carmenere)\M', '\mwhisky\M', '\mvinho\M.*\mbranco\M', '\m(cachaca|gin|licor)\M', '\m(kit|estojo|caixa)\M.*\m(vinho|whisky)\M', '\mvinho\M'],
  array['taca', 'tacas', 'saca-rolha', 'saca rolha', 'adega', 'decanter', 'sem alcool', 'cerveja', 'chope', 'balde'])
on conflict (key) do update set active = true, in_chips = true, categories = excluded.categories, min_price = excluded.min_price,
  hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms, title = excluded.title, subtitle = excluded.subtitle;
