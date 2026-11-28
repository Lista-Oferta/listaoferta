-- Reclassificação completa (p_all) passa a limpar categorias que não batem mais com nenhuma regra.
create or replace function public.classify_products_batch(p_after uuid default null, p_limit int default 2000, p_all boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_last uuid;
  v_updated int;
begin
  with batch as (
    select p.id, p.title
    from public.products p
    where (p_after is null or p.id > p_after)
      and not p.category_locked
      and (p_all or p.category_id is null)
    order by p.id
    limit p_limit
  ),
  target as (
    select b.id,
           public.category_for_product(b.title, (select o.store_id from public.offers o where o.product_id = b.id limit 1)) as cat
    from batch b
  ),
  upd as (
    update public.products p set category_id = t.cat
    from target t
    where p.id = t.id
      and (t.cat is not null or p_all)
      and p.category_id is distinct from t.cat
    returning p.id
  )
  select (select max(id::text)::uuid from batch), (select count(*) from upd) into v_last, v_updated;

  return jsonb_build_object('last_id', v_last, 'updated', v_updated);
end $$;

update public.categories
set keywords = keywords || '{miniatura,carrinho de brinquedo,mini veiculo,hot wheels,pista,massinha,fantasia infantil,blocos de montar,cocomelon,patrulha canina}'::text[]
where slug = 'bebes-brinquedos';
