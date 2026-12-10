-- =========================================================
-- Catálogo enxuto, regras de conteúdo (pedido do dono, 10/12/2026):
--   * categorias bloqueadas (categories.blocked): Mercado e Bebidas inteira (alimentos e bebidas);
--   * remédios: só os sem receita (MIP) de uma lista; injetáveis/ampolas nunca;
--   * produto sem foto (nula, vazia ou "noimage") há mais de 2 dias sai (os 2 dias dão tempo
--     para o scripts/fix-images.ts achar a foto na loja, ex.: Fast Shop).
-- As ofertas saem e ficam bloqueadas (offer_blocks) para a importação não trazer de volta;
-- o produto sai na mesma hora (301 para a categoria).
-- =========================================================

alter table public.categories add column if not exists blocked boolean not null default false;
update public.categories set blocked = true where path = 'bebidas-alimentos' or path like 'bebidas-alimentos/%';

-- Remédio sem receita (MIP) ou item comum de farmácia. Lista curta de propósito: o resto da
-- categoria Medicamentos sai. Para liberar mais um, acrescente o nome aqui.
create or replace function public.is_otc(p_title text)
returns boolean
language sql immutable
set search_path = public
as $$
  select public.norm(p_title) !~ '(injetavel|ampola|seringa)'
     and public.norm(p_title) ~ (
       '\m(dipirona|novalgina|paracetamol|tylenol|ibuprofeno|advil|alivium|aspirina|acido acetilsalicilico|dorflex|neosaldina|doril|anador|buscopan'
    || '|benegrip|resfenol|cimegripe|coristina|multigrip|naldecon|vick|strepsils|benalet|ambroxol|mucosolvan|acetilcisteina|fluimucil|bromexina|guaifenesina'
    || '|eno|sal de fruta|sonrisal|estomazil|luftal|simeticona|epocler|engov|gaviscon|mylanta|omeprazol|dramin|dimenidrinato|floratil|tamarine|lacto purga'
    || '|loratadina|claritin|fexofenadina|allegra'
    || '|soro fisiologico|sorine|rinosoro|maresis|neosoro|lavagem nasal|colirio moura brasil|lacrima|systane|lubrificante ocular'
    || '|nebacetin|bepantol|hipoglos|gelol|salonpas|cataflam emulgel|diclofenaco gel|merthiolate|cicatricure|dermodex'
    || '|albendazol|mebendazol|vermifugo'
    || '|vitamina|polivitaminico|multivitaminico|omega 3|suplemento|colageno|magnesio|zinco|calcio|neutrofer|addera|d3'
    || '|teste de gravidez|preservativo|termometro|curativo|esparadrapo|band aid|gaze)\M'
     );
$$;

-- Por que um produto não pode ficar no site (null = pode).
create or replace function public.product_excluded_reason(
  p_title text, p_category bigint, p_root bigint, p_image text, p_created timestamptz)
returns text
language sql stable
set search_path = public
as $$
  select case
    when exists (select 1 from public.categories c where c.blocked and c.id in (p_category, p_root)) then 'categoria'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude/medicamentos')
         and not public.is_otc(p_title) then 'receita'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude')
         and public.norm(p_title) ~ '\m(\d+ ?mg|comprimidos?|capsulas?|drageas?|ampolas?|injetavel|xarope|gotas)\M'
         and not public.is_otc(p_title) then 'receita'
    when (p_image is null or p_image = '' or p_image like '%noimage%')
         and p_created < now() - interval '2 days' then 'sem_foto'
  end;
$$;

-- Aplica as regras: apaga e bloqueia as ofertas dos produtos excluídos e apaga os produtos.
create or replace function public.catalog_rules(p_batch int default 20000)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
declare
  r      record;
  n_off  int := 0;
  n_prod int;
  days   int;
begin
  create temp table if not exists _excl (id uuid primary key, reason text) on commit drop;
  truncate _excl;
  insert into _excl
  select id, reason from (
    select p.id, public.product_excluded_reason(p.title, p.category_id, p.root_category_id, p.image_url, p.created_at) as reason
    from public.products p
  ) x where reason is not null
  limit p_batch;

  for r in select reason, array_agg(id) as ids from _excl group by reason loop
    days := case r.reason when 'sem_foto' then 30 else 180 end;
    n_off := n_off + public.offers_bulk_delete(
      array(select o.id from public.offers o where o.product_id = any(r.ids)), r.reason, days);
  end loop;

  with d as (
    select p.id, p.slug, c.path
    from public.products p
    join _excl e on e.id = p.id
    left join public.categories c on c.id = p.category_id
    where not exists (select 1 from public.offers o where o.product_id = p.id)
      and not exists (select 1 from public.price_alerts a where a.product_id = p.id and a.active)
  ), g as (
    insert into public.product_gone (slug, category_path)
    select distinct on (slug) slug, path from (
      select slug, path from d
      union all
      select rd.slug, d.path from public.product_redirects rd join d on d.id = rd.product_id
    ) x
    on conflict (slug) do update set category_path = excluded.category_path, gone_at = now()
  )
  delete from public.products p using d where p.id = d.id;
  get diagnostics n_prod = row_count;

  return jsonb_build_object('ofertas', n_off, 'produtos', n_prod,
    'motivos', (select jsonb_object_agg(reason, n) from (select reason, count(*) n from _excl group by 1) x));
end $$;
revoke execute on function public.catalog_rules(int) from public, anon, authenticated;

-- Limpeza constante: regras de conteúdo e depois a limpeza do catálogo
select cron.unschedule('catalog-cleanup') where exists (select 1 from cron.job where jobname = 'catalog-cleanup');
select cron.schedule('catalog-cleanup', '50 2,8,14,20 * * *',
  'set statement_timeout = 0; select public.catalog_rules(); select public.catalog_cleanup()');
