-- Carrefour volta a "só cupons" até o filtro de eletro (awin-feeds.ts) estar no GitHub:
-- o código antigo da importação ignora import_only e traria 3 mil produtos de mercado.
-- Para ligar: update public.stores set max_products = 3000 where slug = 'carrefour';
update public.stores set max_products = 0 where slug = 'carrefour';
