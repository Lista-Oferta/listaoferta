-- Ajustes depois do teste da reclassificação
-- Flores e Presentes: sem "kit presente"/"box" na raiz (pegava kit de perfume) e sem a dica genérica "gifts" por segmento
update public.categories
set keywords = array_remove(array_remove(array_remove(keywords, 'kit presente'), 'box presente'), 'caixa presente'),
    neg_keywords = neg_keywords || array['copo', 'caneca termica', 'colonia', 'desodorante', 'body spray', 'serum', 'kit tratamento', 'instance', 'egeo', 'malbec', 'lily', 'floratta', 'brinco', 'colar', 'pulseira', 'placas? decorativas?', 'quadro'],
    store_keywords = array['flores', 'flowers', 'giuliana']
where path = 'flores-presentes';
update public.categories set keywords = array_remove(keywords, 'kit presente') where path = 'flores-presentes/cestas';

-- "Vinho" como cor em roupa íntima, praia e acessórios de moda
update public.categories
set neg_keywords = neg_keywords || array['short', 'shorts', 'bermuda', 'sutia', 'lingerie', 'calcinha', 'cueca', 'meia', 'meias', 'biquini', 'maio', 'regata', 'top', 'cropped', 'legging', 'saia', 'macacao', 'body', 'pijama', 'camisola', 'polo', 'jeans', 'trico', 'tricot', 'cardigan', 'colete', 'luva', 'cachecol', 'gorro', 'bone', 'chinelo', 'rasteira', 'scarpin', 'mocassim', 'sapatenis', 'mule', 'papete', 'tamanco', 'esmalte', 'cor vinho', 'feminino', 'masculino', 'infantil']
where slug = 'vinhos-e-destilados' and not ('sutia' = any(neg_keywords));

-- Reclassificação com alvo: só aplica a mudança quando o produto VAI para uma das raízes de p_into
-- ou SAI de uma das categorias de p_from (as que estavam erradas); o resto do catálogo fica como está.
drop function if exists public.reclassify_products(text[], int);
create or replace function public.reclassify_products(p_roots text[], p_into text[], p_from text[], p_limit int default 200000)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
as $$
declare n int;
begin
  create temp table if not exists _rc (id uuid primary key, cat bigint) on commit drop;
  truncate _rc;
  insert into _rc
  select p.id, public.classify_product(o.title, o.category_hint, o.store_id)
  from public.products p
  join lateral (select o.title, o.category_hint, o.store_id from public.offers o where o.product_id = p.id order by o.price limit 1) o on true
  where p.root_category_id in (select id from public.categories where slug = any(p_roots))
  limit p_limit;

  update public.products p
  set category_id = r.cat, root_category_id = coalesce(c.parent_id, c.id), updated_at = now()
  from _rc r
  join public.categories c on c.id = r.cat
  left join public.categories nr on nr.id = coalesce(c.parent_id, c.id)
  where p.id = r.id and r.cat is not null and p.category_id is distinct from r.cat
    and (nr.slug = any(p_into)
         or exists (select 1 from public.categories oc where oc.id = p.category_id and (oc.path = any(p_from) or oc.slug = any(p_from))));
  get diagnostics n = row_count;
  return jsonb_build_object('avaliados', (select count(*) from _rc), 'mudaram', n);
end $$;
revoke execute on function public.reclassify_products(text[], text[], text[], int) from public, anon, authenticated;
grant execute on function public.reclassify_products(text[], text[], text[], int) to service_role;
