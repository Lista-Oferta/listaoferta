-- Fast Shop pausada (12/12/2026): a Awin desligou a conta pessoa física e a de pessoa jurídica ainda não foi aprovada,
-- então os links da Fast Shop não rendem comissão. Até aprovar:
--   - max_products = 0: a importação da Awin nem baixa o feed e trim_store_catalog tira todas as ofertas
--     (bloqueadas 30 dias com motivo 'limite'). Produto vendido em outra loja continua com a oferta da outra loja;
--     produto só da Fast Shop sai das listas e, depois de 7 dias sem oferta, vira 301 para o produto vivo mais parecido.
--   - is_active = false: a importação de cupons pula a loja (apps/ingest/src/sync.ts) e os cupons ativos saem agora.
-- Para religar (depois da aprovação no PJ):
--   update public.stores set max_products = null, is_active = true where slug = 'fastshop';
--   delete from public.offer_blocks b using public.stores s where s.id = b.store_id and s.slug = 'fastshop' and b.reason = 'limite';
--   e tirar "paused" da Fast Shop em apps/web/src/lib/menu.ts.

update public.stores set max_products = 0, is_active = false where slug = 'fastshop';

update public.coupons c set is_active = false
from public.stores s
where s.id = c.store_id and s.slug = 'fastshop' and c.is_active;

-- tira as ofertas já (sem esperar a limpeza do pg_cron); ~650 ofertas, cabe num lote
select public.trim_store_catalog(id) from public.stores where slug = 'fastshop';
