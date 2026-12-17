-- Fast Shop de volta (17/12/2026, pedido do dono): aprovada na conta CNPJ (MEI) da Awin, que tem prioridade
-- na importação de feeds (apps/ingest/scripts/awin-feeds.ts) e de cupons (apps/ingest/src/index.ts).
-- Desfaz 20261212220000_fastshop_pausa.sql: volta a importar produtos e cupons; as ofertas tiradas pelo limite
-- deixam de ser bloqueadas para entrarem na próxima importação da Awin.

update public.stores set max_products = null, is_active = true where slug = 'fastshop';

delete from public.offer_blocks b
using public.stores s
where s.id = b.store_id and s.slug = 'fastshop' and b.reason = 'limite';
