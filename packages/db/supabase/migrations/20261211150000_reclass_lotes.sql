-- Reclassificação em lotes (a de uma vez só derrubou o site em 10/12/2026):
-- fila com os produtos das categorias revistas; o pg_cron processa 1.500 a cada 3 min e se desliga ao esvaziar.
create table if not exists public.reclass_queue (id uuid primary key);
alter table public.reclass_queue enable row level security;
revoke all on public.reclass_queue from anon, authenticated;

insert into public.reclass_queue (id)
select p.id from public.products p
where p.root_category_id in (select id from public.categories where slug = any(array['ferramentas','automotivo','acessorios','casa-decoracao','vinhos-e-destilados','celulares','informatica']))
on conflict do nothing;

create or replace function public.reclassify_batch(p_n int default 1500)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare n int; left_n int;
  p_into text[] := array['acessorios','flores-presentes'];
  p_from text[] := array['ferramentas/jardim-lazer','automotivo/motos-equipamentos','automotivo/pecas-auto','automotivo','acessorios',
                         'vinhos-e-destilados','vinhos-e-destilados/vinhos','vinhos-e-destilados/whisky','vinhos-e-destilados/espumantes','vinhos-e-destilados/destilados'];
begin
  create temp table if not exists _rb (id uuid primary key, cat bigint) on commit drop;
  truncate _rb;
  with q as (delete from public.reclass_queue where id in (select id from public.reclass_queue limit p_n) returning id)
  insert into _rb
  select q.id, public.classify_product(o.title, o.category_hint, o.store_id)
  from q join lateral (select o.title, o.category_hint, o.store_id from public.offers o where o.product_id = q.id order by o.price limit 1) o on true;

  update public.products p
  set category_id = r.cat, root_category_id = coalesce(c.parent_id, c.id), updated_at = now()
  from _rb r
  join public.categories c on c.id = r.cat
  left join public.categories nr on nr.id = coalesce(c.parent_id, c.id)
  where p.id = r.id and r.cat is not null and p.category_id is distinct from r.cat
    and (nr.slug = any(p_into)
         or exists (select 1 from public.categories oc where oc.id = p.category_id and (oc.path = any(p_from) or oc.slug = any(p_from))));
  get diagnostics n = row_count;
  select count(*) into left_n from public.reclass_queue;
  if left_n = 0 then
    perform cron.unschedule('reclass-lotes');
  end if;
  return jsonb_build_object('mudaram', n, 'restam', left_n);
end $$;
revoke execute on function public.reclassify_batch(int) from public, anon, authenticated;
grant execute on function public.reclassify_batch(int) to service_role;

select cron.schedule('reclass-lotes', '*/3 * * * *', 'set statement_timeout = 0; select public.reclassify_batch(1500)');
