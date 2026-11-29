-- Recalcula caches após a deduplicação
set statement_timeout = 0;
select public.refresh_home_cache();
select public.refresh_home_curation();
