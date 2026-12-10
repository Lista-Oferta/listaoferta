-- LEGO em destaque na home (pedido do dono, 10/12/2026): vitrine oculta marca-lego para
-- "Compre pela marca", o botão "Por marca" dos destaques e a página /loja/lego.
-- Produtos chegam pelo feed da Awin (Lego BR).
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'marca-lego', 'LEGO', null, 213, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       array[st.name], '{}', 60, null, 12, 12,
       array['\m(star wars|millennium falcon|harry potter|hogwarts|technic|lamborghini|ferrari|porsche|bugatti)\M',
             '\m(icons|botanicals?|flores|bonsai|orquidea|buque)\M', '\m(marvel|batman|super mario|minecraft|ninjago|disney)\M',
             '\m(city|friends|creator|speed champions)\M', '^lego\M'],
       '{chaveiro,ima,meia,meias,camiseta,mochila,estojo,livro,caderno,luminaria,gift card,cartao presente,sacola}'
from public.stores st where st.slug = 'lego'
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_items = excluded.max_items, per_category = excluded.per_category,
  hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms;
