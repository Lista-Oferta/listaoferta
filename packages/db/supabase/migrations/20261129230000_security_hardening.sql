-- =========================================================
-- Segurança (revisão de 29/11/2026)
--  1. RLS ligado em TODAS as tabelas do schema public (rede de segurança; as de leitura pública já têm política)
--  2. Funções SECURITY DEFINER (rodam como dono e ignoram RLS) só pela chave de serviço:
--     nenhuma delas é usada pelo site com a chave pública.
--  3. Funções novas com SECURITY DEFINER também nascem sem acesso público (event trigger).
-- =========================================================

do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity loop
    execute format('alter table public.%I enable row level security', r.relname);
    raise notice 'RLS ligado em %', r.relname;
  end loop;

  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;

-- Funções SECURITY DEFINER criadas no futuro: tira o acesso público automaticamente
create or replace function public.lock_security_definer() returns event_trigger
language plpgsql
as $$
declare r record;
begin
  for r in select * from pg_event_trigger_ddl_commands() where object_type = 'function' and schema_name = 'public' loop
    if exists (select 1 from pg_proc where oid = r.objid and prosecdef) then
      execute format('revoke execute on function %s from public, anon, authenticated', r.objid::regprocedure);
      execute format('grant execute on function %s to service_role', r.objid::regprocedure);
    end if;
  end loop;
end $$;

drop event trigger if exists lock_security_definer;
create event trigger lock_security_definer on ddl_command_end
  when tag in ('CREATE FUNCTION', 'ALTER FUNCTION')
  execute function public.lock_security_definer();
