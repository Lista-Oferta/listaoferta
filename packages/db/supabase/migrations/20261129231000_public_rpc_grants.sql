-- Corrige 20261129230000: as funções de LEITURA usadas pelo site com a chave pública voltam a ser executáveis.
-- Lista branca: qualquer outra função SECURITY DEFINER continua só com a chave de serviço.
create table if not exists public.public_rpc (name text primary key);
alter table public.public_rpc enable row level security;
insert into public.public_rpc (name) values
  ('category_counts'), ('featured_products'), ('search_products'), ('suggest_products'),
  ('search_suggest'), ('sitemap_products'), ('sitemap_product_count'), ('correct_query')
on conflict do nothing;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in (select name from public.public_rpc) loop
    execute format('grant execute on function %s to anon, authenticated, service_role', r.sig);
  end loop;
end $$;

-- O gatilho de eventos respeita a lista branca
create or replace function public.lock_security_definer() returns event_trigger
language plpgsql
as $$
declare r record; fname text;
begin
  for r in select * from pg_event_trigger_ddl_commands() where object_type = 'function' and schema_name = 'public' loop
    select proname into fname from pg_proc where oid = r.objid and prosecdef;
    if fname is not null and fname not in (select name from public.public_rpc) then
      execute format('revoke execute on function %s from public, anon, authenticated', r.objid::regprocedure);
      execute format('grant execute on function %s to service_role', r.objid::regprocedure);
    end if;
  end loop;
end $$;
