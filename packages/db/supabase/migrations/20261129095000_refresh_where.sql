-- refresh_home_cache: UPDATE com WHERE (o Supabase bloqueia UPDATE sem WHERE vindo da API)
create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '300s'
as $$
declare r record;
begin
  -- Contagens: subcategoria = produtos dela; principal = soma (root_category_id)
  with own as (
    select category_id as id, count(*)::int as n from public.products
    where offer_count > 0 and category_id is not null group by category_id
  ),
  root as (
    select root_category_id as id, count(*)::int as n from public.products
    where offer_count > 0 and root_category_id is not null group by root_category_id
  )
  update public.categories cat
  set product_count = case when cat.parent_id is null
                           then coalesce((select n from root where root.id = cat.id), 0)
                           else coalesce((select n from own where own.id = cat.id), 0) end
  where cat.id is not null;

  insert into public.home_cache (key, data, updated_at)
  values ('featured:all',
          (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(public.compute_featured(null, 30)) e
           where e->>'category' is distinct from 'Farmácia e Saúde'),
          now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  insert into public.home_cache (key, data, updated_at)
  values ('facets:all', public.compute_facets(null), now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  for r in select slug from public.categories where product_count > 0 loop
    insert into public.home_cache (key, data, updated_at)
    values ('featured:' || r.slug, public.compute_featured(r.slug, 24), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();

    insert into public.home_cache (key, data, updated_at)
    values ('facets:' || r.slug, public.compute_facets(r.slug), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();
  end loop;

  -- Caches de categorias que ficaram vazias
  delete from public.home_cache h
  where (h.key like 'featured:%' or h.key like 'facets:%')
    and h.key not in ('featured:all', 'facets:all')
    and not exists (select 1 from public.categories cc
                    where cc.product_count > 0 and (h.key = 'featured:' || cc.slug or h.key = 'facets:' || cc.slug));

  perform public.rebuild_search_words();
end $$;
revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;
