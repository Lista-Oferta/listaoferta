-- Ofertas para o criador de posts (/api/feed/ofertas): produtos com foto e oferta, por desconto
set statement_timeout = 0;
create index if not exists products_deals_idx on public.products (discount_pct desc, min_price)
  where offer_count > 0 and image_url is not null;
