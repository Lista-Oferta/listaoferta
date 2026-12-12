-- Depois da pausa da Fast Shop: refaz já as cópias da home, faixa e guia de Natal, topo e destaques da IA
-- (sem esperar o pg_cron de 2–3 h). Job único, em sequência, que se desliga sozinho.
select cron.schedule('fastshop-atualiza', '* * * * *', $job$set statement_timeout = 0;
select public.refresh_home_cache();
select public.refresh_home_curation();
select public.refresh_home_ai();
select public.refresh_home_hero();
select public.refresh_gift_guide('natal');
select cron.unschedule('fastshop-atualiza');$job$);
