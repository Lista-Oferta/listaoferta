-- Farmácia e Saúde separada de Beleza; fica fora da vitrine geral da home.
insert into public.categories (slug, name, path, sort_order, priority, image_url, description, keywords) values
  ('saude', 'Farmácia e Saúde', 'saude', 19, 62, null,
   'Medicamentos isentos de prescrição, vitaminas e cuidados com a saúde.',
   '{farmacia,drogaria,manipulacao,remedio,remedios,medicamento,nasal,descongestionante,soro fisiologico,vitamina,polivitaminico,termometro,curativo,curativos,health,saude,bem-estar,comprimido,comprimidos,capsula,capsulas,generico,xarope,pomada,colirio,minoxidil,repositor eletrolitico,remedios e cosmeticos}')
on conflict (slug) do update set
  name = excluded.name, sort_order = excluded.sort_order, priority = excluded.priority,
  description = excluded.description, keywords = excluded.keywords;

update public.categories
set keywords = array(select k from unnest(keywords) k where k not in ('farmacia','drogaria','manipulacao','saude','bem-estar','health'))
where slug = 'beleza';

-- Vitrine geral sem Farmácia e Saúde (na página da categoria continua aparecendo)
create or replace function public.refresh_home_cache() returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
declare c record;
begin
  update public.categories cat set product_count = coalesce(s.n, 0)
  from (
    select c2.id, count(p.id)::int as n
    from public.categories c2
    left join public.products p on p.category_id = c2.id and p.offer_count > 0
    group by c2.id
  ) s
  where s.id = cat.id;

  insert into public.home_cache (key, data, updated_at)
  values ('featured:all',
          (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(public.compute_featured(null, 30)) e
           where e->>'category' is distinct from 'Farmácia e Saúde'),
          now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  for c in select slug from public.categories where product_count > 0 loop
    insert into public.home_cache (key, data, updated_at)
    values ('featured:' || c.slug, public.compute_featured(c.slug, 24), now())
    on conflict (key) do update set data = excluded.data, updated_at = now();
  end loop;
end $$;

revoke execute on function public.refresh_home_cache() from public, anon, authenticated;
grant  execute on function public.refresh_home_cache() to service_role;
