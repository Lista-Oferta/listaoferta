-- Menos carga no banco (plano gratuito: o limite de disco esgotou em 30/11/2026 com robôs + rotinas a cada 30 min).
-- Os preços só são importados 3x/dia (ingest), então atualizar os caches a cada 2-3 horas basta.
select cron.schedule('refresh-home-cache',      '0 */2 * * *',  'select public.refresh_home_cache()');
select cron.schedule('refresh-home-curation',   '10 */2 * * *', 'select public.refresh_home_curation()');
select cron.schedule('refresh-has-coupon',      '20 */3 * * *', 'select public.refresh_has_coupon()');
select cron.schedule('refresh-search-trending', '40 */3 * * *', 'select public.refresh_search_trending()');
