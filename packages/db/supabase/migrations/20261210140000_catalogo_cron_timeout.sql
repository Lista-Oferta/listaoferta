-- A limpeza do catálogo pode passar dos 2 min do limite padrão do banco: sem limite só neste job.
select cron.unschedule('catalog-cleanup') where exists (select 1 from cron.job where jobname = 'catalog-cleanup');
select cron.schedule('catalog-cleanup', '50 2,8,14,20 * * *', 'set statement_timeout = 0; select public.catalog_cleanup()');
