-- refresh_home_curation e refresh_home_cache estouravam o limite de 2 min em metade das execuções
-- (vitrines novas, com-cupom com 160 itens). Como as outras rotinas pesadas, rodam sem limite.
select cron.alter_job(jobid, command := 'set statement_timeout = 0; select public.refresh_home_curation()')
from cron.job where jobname = 'refresh-home-curation';
select cron.alter_job(jobid, command := 'set statement_timeout = 0; select public.refresh_home_cache()')
from cron.job where jobname = 'refresh-home-cache';
select cron.alter_job(jobid, command := 'set statement_timeout = 0; select public.refresh_has_coupon(); select public.refresh_coupon_section()')
from cron.job where jobname = 'refresh-has-coupon';
