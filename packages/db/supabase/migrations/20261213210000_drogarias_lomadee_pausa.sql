-- Drogasmil e Drogaria Rosário pausadas (13/12/2026): a Lomadee responde "brand is disabled" no link de afiliado
-- (404 no lmdee.link), então o clique não chega na loja nem rende comissão. ~1.950 ofertas.
-- Mesmo método da Fast Shop (20261212220000_fastshop_pausa.sql):
--   - max_products = 0: trim_store_catalog tira todas as ofertas (bloqueadas 30 dias, motivo 'limite') e a importação
--     não traz de novo. Produto vendido em outra loja continua com a oferta dela; produto só dessas lojas sai das listas e,
--     depois de 7 dias sem oferta, vira 301 para o produto vivo mais parecido.
--   - is_active = false: a importação de cupons pula a loja e os cupons ativos saem agora.
-- Para religar (se a Lomadee reativar a marca):
--   update public.stores set max_products = null, is_active = true where slug in ('drogasmil', 'drogaria-rosario');
--   delete from public.offer_blocks b using public.stores s
--     where s.id = b.store_id and s.slug in ('drogasmil', 'drogaria-rosario') and b.reason = 'limite';

update public.stores set max_products = 0, is_active = false where slug in ('drogasmil', 'drogaria-rosario');

update public.coupons c set is_active = false
from public.stores s
where s.id = c.store_id and s.slug in ('drogasmil', 'drogaria-rosario') and c.is_active;

-- Tira as ofertas e refaz já as cópias da home (sem esperar o pg_cron de 2–3 h), num job único em sequência que se
-- desliga sozinho (fora da migração: ~1.950 ofertas + refresh passam do limite de 2 min de um comando).
select cron.schedule('drogarias-pausa', '* * * * *', $job$set statement_timeout = 0;
select public.trim_store_catalog(id) from public.stores where slug in ('drogasmil', 'drogaria-rosario');
select public.refresh_has_coupon();
select public.refresh_home_cache();
select public.refresh_home_curation();
select public.refresh_home_ai();
select public.refresh_home_hero();
select public.refresh_gift_guide('natal');
select cron.unschedule('drogarias-pausa');$job$);
