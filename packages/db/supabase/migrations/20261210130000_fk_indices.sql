-- Índices nas chaves estrangeiras que apontam para offers/products: sem eles, cada oferta ou
-- produto apagado fazia o banco ler a tabela inteira (clicks: 40 mil linhas por oferta apagada).
create index if not exists clicks_offer_id_idx on public.clicks (offer_id) where offer_id is not null;
create index if not exists product_redirects_product_id_idx on public.product_redirects (product_id);
create index if not exists home_ai_picks_product_id_idx on public.home_ai_picks (product_id);
