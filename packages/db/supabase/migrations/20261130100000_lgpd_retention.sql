-- LGPD: guardar dados pessoais só pelo tempo necessário.
-- - alertas não confirmados: apagados depois de 7 dias;
-- - alertas desativados (modelo antigo de cancelamento): apagados;
-- - search_log já se limpa em 90 dias (refresh_search_trending) e não guarda IP;
-- - clicks não guarda IP (só país e um hash parcial do navegador); apagados depois de 13 meses.
create or replace function public.lgpd_cleanup() returns void
language plpgsql security definer
set search_path = public
as $$
begin
  delete from public.price_alerts where not confirmed and created_at < now() - interval '7 days';
  delete from public.price_alerts where not active;
  delete from public.clicks where created_at < now() - interval '13 months';
end $$;
revoke execute on function public.lgpd_cleanup() from public, anon, authenticated;

select cron.unschedule('lgpd_cleanup') where exists (select 1 from cron.job where jobname = 'lgpd_cleanup');
select cron.schedule('lgpd_cleanup', '41 4 * * *', $$select public.lgpd_cleanup()$$);
