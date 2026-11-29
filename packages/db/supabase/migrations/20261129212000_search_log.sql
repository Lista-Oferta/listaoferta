-- Registro de buscas (só o termo e a quantidade de resultados; nenhum dado pessoal)
--   search:trending → buscas em alta (7 dias, com resultado) no dropdown
--   search:misses   → o que procuram e não encontram (para curadoria/afiliações) — ver em home_cache
create table if not exists public.search_log (
  id         bigint generated always as identity primary key,
  q          text not null,
  results    int not null,
  created_at timestamptz not null default now()
);
create index if not exists search_log_created_idx on public.search_log (created_at);
alter table public.search_log enable row level security;  -- sem políticas: só a chave de serviço grava/lê

create or replace function public.refresh_search_trending() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
begin
  delete from public.search_log where created_at < now() - interval '90 days';

  insert into public.home_cache (key, data, updated_at)
  select 'search:trending', coalesce(jsonb_agg(q order by n desc), '[]'::jsonb), now()
  from (
    select public.norm_key(q) as q, count(*) as n
    from public.search_log
    where created_at > now() - interval '7 days' and results > 0 and length(q) between 3 and 40
    group by public.norm_key(q)
    having count(*) >= 2
    order by count(*) desc
    limit 8
  ) t
  on conflict (key) do update set data = excluded.data, updated_at = now();

  insert into public.home_cache (key, data, updated_at)
  select 'search:misses', coalesce(jsonb_agg(jsonb_build_object('q', q, 'n', n) order by n desc), '[]'::jsonb), now()
  from (
    select public.norm_key(q) as q, count(*) as n
    from public.search_log
    where created_at > now() - interval '30 days' and results = 0
    group by public.norm_key(q)
    order by count(*) desc
    limit 100
  ) t
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_search_trending() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'refresh-search-trending';
select cron.schedule('refresh-search-trending', '17 * * * *', 'select public.refresh_search_trending()');
