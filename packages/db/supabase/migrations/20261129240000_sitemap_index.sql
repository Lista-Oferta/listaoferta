-- Sitemap de produtos rápido: índice cobrindo (id, slug, updated_at) só dos produtos com oferta
set statement_timeout = 0;
create index if not exists products_sitemap_idx on public.products (id) include (slug, updated_at) where offer_count > 0;
vacuum (analyze) public.products;
