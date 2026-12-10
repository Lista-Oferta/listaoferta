-- =========================================================
-- Vinhos e Destilados (pedido do dono, 10/12/2026): bebida alcoólica de presente
-- (vinhos, espumantes, whisky, cachaça, gin, licor...). Sem cerveja, chope, drinks
-- prontos/ice, energético, refrigerante, suco, água e "sem álcool". Mercado (alimentos)
-- continua bloqueado.
-- A antiga subcategoria bebidas-alimentos/bebidas (id preservado, as indicações de loja
-- Jolimont/Exypna seguem) vira a categoria principal vinhos-e-destilados.
-- Uvas e "tinto/branco" só valem nas subcategorias (require_parent): perfume "Malbec" e tênis branco não viram vinho.
-- =========================================================

update public.categories set
  slug = 'vinhos-e-destilados', name = 'Vinhos e Destilados', path = 'vinhos-e-destilados', parent_id = null,
  blocked = false, sort_order = 19, priority = 118,
  image_url = '/images/cat/vinhos-e-destilados.webp',
  description = 'Vinhos, espumantes, whisky, cachaça, gin e licores para presentear. Venda proibida para menores de 18 anos.',
  keywords = array['vinhos?( tinto| branco| rose| seco| suave| verde| do porto| fino)?', 'espumantes?', 'champagnes?', 'prosecco',
    'whisky', 'whiskey', 'bourbon', 'single malt', 'vodka', 'gin', 'rum', 'cachaca', 'licor(es)?', 'tequila', 'mezcal',
    'conhaque', 'cognac', 'brandy', 'grappa', 'vermute', 'pisco', 'absinto', 'aperitivo', 'amarula', 'jagermeister',
    '(cabernet|merlot|malbec|carmenere|chardonnay|sauvignon|pinot|tannat|syrah|tempranillo|moscatel|lambrusco|primitivo|sangiovese)( (sauvignon|blanc|noir|grigio))? \d{3} ?ml',
    'tinto (seco|suave|reserva)', 'branco (seco|suave)', 'rose seco', 'garrafa \d{3} ?ml'],
  neg_keywords = array[
    -- bebida "rápida" ou sem álcool
    'cervejas?', 'chope', 'chopp', 'beer', 'pilsen', 'lager', 'ice', 'beats', 'drinks? prontos?', 'coquetel pronto', 'hard seltzer', 'seltzer',
    'energeticos?', 'energy drink', 'refrigerantes?', 'sucos?', 'agua', 'kombucha', 'isotonico', 'cha gelado', 'sem alcool', 'zero alcool', 'xarope',
    -- acessório, decoração e beleza com nome de bebida
    'taca', 'tacas', 'copo', 'copos', 'adega', 'cervejeira', 'abridor', 'saca[- ]rolhas', 'decanter', 'balde', 'porta[- ]vinhos?',
    'rack (de|para) vinhos?', 'livro', 'jarra', 'camiseta', 'caneca', 'bone', 'chaveiro', 'quadro', 'adesivo', 'luminaria', 'vela',
    'perfume', 'colonia', 'desodorante', 'eau de', 'parfum', 'edp', 'edt', 'body splash', 'hidratante', 'sabonete', 'shampoo',
    'condicionador', 'creme', 'locao', 'oleo', 'gel', 'batom', 'esmalte', 'aromatizador', 'difusor', 'essencia', 'sachet',
    'bombom', 'bombons', 'chocolate', 'trufa', 'panetone', 'bala', 'doce', 'tempero', 'molho', 'vinagre'],
  req_keywords = '{}', store_keywords = array['vinicola', 'wine', 'evino', 'vivavinho', 'jolimont', 'exypna', 'grand cru'],
  require_parent = false
where id = 130;

update public.categories
set store_keywords = array_remove(array_remove(array_remove(array_remove(array_remove(array_remove(
      store_keywords, 'bebidas?'), 'vinhos?'), 'vinicola'), 'wine'), 'evino'), 'grand cru'),
    description = 'Alimentos e cafés.'
where slug = 'bebidas-alimentos';

insert into public.categories (slug, name, path, parent_id, sort_order, priority, description, keywords, neg_keywords, req_keywords, store_keywords, require_parent)
select v.slug, v.name, 'vinhos-e-destilados/' || v.slug, 130, 1900 + v.ord, v.prio, v.descr, v.kw, '{}', '{}', '{}', true
from (values
  ('espumantes', 'Espumantes e champagnes', 1, 10, 'Espumantes, champagnes e proseccos para brindar e presentear.',
     array['espumantes?', 'champagnes?', 'prosecco', 'moscatel espumante', 'brut']),
  ('whisky', 'Whisky', 2, 20, 'Whisky escocês, bourbon e single malt.',
     array['whisky', 'whiskey', 'bourbon', 'single malt', 'blended scotch']),
  ('destilados', 'Cachaça, gin e destilados', 3, 30, 'Cachaça, gin, vodka, rum, tequila, conhaque e licores.',
     array['cachaca', 'gin', 'vodka', 'rum', 'tequila', 'mezcal', 'conhaque', 'cognac', 'brandy', 'grappa', 'pisco', 'absinto',
           'licor(es)?', 'vermute', 'aperitivo', 'amarula', 'jagermeister']),
  ('vinhos', 'Vinhos', 4, 40, 'Vinhos tintos, brancos e rosés nacionais e importados.',
     array['vinhos?', 'tinto', 'branco', 'rose',
           'cabernet', 'merlot', 'malbec', 'carmenere', 'chardonnay', 'sauvignon', 'pinot', 'tannat', 'syrah', 'tempranillo',
           'moscatel', 'lambrusco', 'primitivo', 'sangiovese', 'porto'])
) as v(slug, name, ord, prio, descr, kw)
on conflict (slug) do update set name = excluded.name, path = excluded.path, parent_id = excluded.parent_id,
  sort_order = excluded.sort_order, priority = excluded.priority, description = excluded.description, keywords = excluded.keywords, require_parent = true;

-- Só bebida de presente: o que escapar da classificação (cerveja, ice, lata, sem álcool) sai pela regra.
create or replace function public.product_excluded_reason(
  p_title text, p_category bigint, p_root bigint, p_image text, p_created timestamptz)
returns text
language sql stable
set search_path = public
as $$
  select case
    when exists (select 1 from public.categories c where c.blocked and c.id in (p_category, p_root)) then 'categoria'
    when 130 in (p_category, p_root)
         and public.norm(p_title) ~ '\m(cervejas?|chope|chopp|beer|pilsen|lager|ice|beats|drinks? prontos?|hard seltzer|energetico|refrigerante|suco|agua|kombucha|sem alcool|zero alcool|latas?|long neck)\M'
         then 'categoria'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude/medicamentos')
         and not public.is_otc(p_title) then 'receita'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude')
         and public.norm(p_title) ~ '\m(\d+ ?mg|comprimidos?|capsulas?|drageas?|ampolas?|injetavel|xarope|gotas)\M'
         and not public.is_otc(p_title) then 'receita'
    when (p_image is null or p_image = '' or p_image like '%noimage%')
         and p_created < now() - interval '2 days' then 'sem_foto'
  end;
$$;

-- Ofertas barradas por "categoria" podem voltar na próxima importação (vinhos da Giuliana Flores,
-- perfumes "Malbec" do Boticário que caíam em bebidas). O que for alimento é barrado de novo.
-- Carrefour fica de fora (só cupons).
delete from public.offer_blocks b
where b.reason = 'categoria'
  and b.store_id not in (select id from public.stores where slug = 'carrefour');
