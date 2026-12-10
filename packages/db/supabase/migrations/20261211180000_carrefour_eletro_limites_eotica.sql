-- 1. Lojas com catálogo filtrado: só entram produtos que casam com stores.import_only (na importação)
--    e só ficam os das raízes de stores.allowed_roots (na limpeza a cada 6 h)
alter table public.stores add column if not exists import_only text;
alter table public.stores add column if not exists allowed_roots text[];

-- Carrefour: só celulares, informática, TV e áudio, games, eletrodomésticos e eletroportáteis (sem mercado)
update public.stores
set max_products = 3000,
    import_only = '(celular|smartphone|iphone|galaxy|telefon|informatica|notebook|computador|tablet|monitor|impressora|\mtvs?\M|televis|smart ?tv|audio|fones?|headset|caixa de som|soundbar|home theater|games?|videogame|console|playstation|xbox|nintendo|eletrodomest|eletroportat|geladeira|refrigerador|freezer|frigobar|fogao|cooktop|forno eletrico|micro.?ondas|lavadora|lava e seca|lava.loucas|secadora|ar.condicionado|climatizador|air ?fryer|fritadeira|cafeteira|liquidificador|batedeira|aspirador|ventilador|purificador|smartwatch|relogio inteligente)',
    allowed_roots = array['celulares','informatica','tv-audio','games','eletrodomesticos','eletroportateis']
where slug = 'carrefour';

create or replace function public.store_import_info(p_network text, p_network_store_id text)
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object(
    'name', s.name,
    'own_brands', to_jsonb(s.own_brands),
    'cap', coalesce(s.max_products, 10000),
    'import_only', s.import_only,
    'hot_pages', coalesce((
      select jsonb_agg(distinct lower(split_part(split_part(o.url, '?', 1), '#', 1)))
      from public.offers o
      join public.products p on p.id = o.product_id
      where o.store_id = s.id
        and (cardinality(p.store_names) > 1
             or exists (select 1 from public.clicks c
                        where c.store_id = s.id and c.product_id = o.product_id
                          and c.created_at > now() - interval '90 days'))
    ), '[]'::jsonb)
  )
  from public.stores s
  where s.network = p_network and s.network_store_id = p_network_store_id;
$$;
revoke execute on function public.store_import_info(text, text) from public, anon, authenticated;
grant execute on function public.store_import_info(text, text) to service_role;

create or replace function public.store_root_guard()
returns int
language plpgsql security definer
set search_path = public
as $$
declare n int := 0;
begin
  select coalesce(sum(public.offers_bulk_delete(array(
    select o.id from public.offers o
    join public.products p on p.id = o.product_id
    left join public.categories rc on rc.id = p.root_category_id
    where o.store_id = s.id and (rc.slug is null or not (rc.slug = any(s.allowed_roots)))
  ), 'categoria', 180)), 0) into n
  from public.stores s
  where s.allowed_roots is not null;
  return n;
end $$;
revoke execute on function public.store_root_guard() from public, anon, authenticated;
grant execute on function public.store_root_guard() to service_role;

select cron.alter_job(20, command := 'set statement_timeout = 0; select public.catalog_rules(); select public.store_root_guard(); select public.catalog_cleanup()');

-- 2. Limites pedidos pelo dono
update public.stores set max_products = 1000 where name = 'Catran';
update public.stores set max_products = 2000 where slug = 'olympikus' or name = 'Olympikus';

-- 3. eÓtica: todas as fotos do feed redirecionam para o "noimage" da Awin e o site dela bloqueia a foto direta.
--    Sem foto não fica: sai do catálogo (cupons continuam) e das marcas foco
update public.stores set max_products = 0 where slug = 'eotica';
select public.offers_bulk_delete(array(
  select o.id from public.offers o join public.stores s on s.id = o.store_id where s.slug = 'eotica'
), 'sem_foto', 30);
delete from public.home_sections where key = 'marca-eotica';
delete from public.home_cache where key = 'section:marca-eotica';
