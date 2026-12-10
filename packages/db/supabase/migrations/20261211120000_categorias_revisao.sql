-- Revisão da categorização (pedido do dono, 10/12/2026)
--  1. "Acessórios" vira categoria principal (era moda/acessorios-moda): óculos, bolsas, relógios, joias, carteiras, bonés
--  2. "Flores e Presentes" nova (Giuliana Flores caía em Ferramentas > Jardim)
--  3. Motos sem celular "Moto g"/fones Moto Buds nem cestas "Baú" da Giuliana
--  4. Anhanguera Ferramentas (micrômetros, insertos) limitada a 300 produtos
--  5. Mais itens sem valor para o usuário fora do catálogo (gift card, frete, montagem, embalagem de presente...)
--  6. Ordem das categorias (desejo + cliques; Pet mais cedo)
--  7. Função de reclassificação (só grava o que muda)

-- 1. Acessórios: a sub vira raiz, mantendo o id (produtos e links seguem)
update public.categories
set parent_id = null, slug = 'acessorios', path = 'acessorios', name = 'Acessórios', priority = 112, require_parent = false,
    store_keywords = array['oculos','otica','joias','aliancas','bolsas','relojoaria']
where path = 'moda/acessorios-moda';

insert into public.categories (parent_id, slug, path, name, sort_order, priority, keywords, neg_keywords, require_parent)
select r.id, v.slug, 'acessorios/' || v.slug, v.name, v.so, 50, v.kw, v.neg, false
from public.categories r,
(values
  ('oculos', 'Óculos', 1001, array['oculos( de sol)?', 'armacao', 'armacoes', 'ray.?ban', 'oakley', 'lentes polarizadas'], array['oculos (de protecao|de seguranca|de natacao|ampla visao|3d|vr|de realidade)', 'lente de contato']),
  ('bolsas-mochilas', 'Bolsas, mochilas e malas', 1002, array['bolsas?', 'mochilas?', 'necessaires?', 'malas?( de viagem| de bordo)?', 'pochete', 'shoulder bag', 'clutch', 'bucket', 'frasqueira', 'bag'], array['bolsa (termica|de gelo|de agua quente|interna moto|de colostomia|de soro|maternidade)', 'mochila (cargueira|de hidratacao|de camping|de ataque)', 'mala (de ferramentas|de bordo de ferramentas)']),
  ('relogios', 'Relógios', 1003, array['relogios?'], array['relogio de parede', 'relogio comparador', 'relogio apalpador', 'relogio de ponto', 'smartwatch']),
  ('joias-bijuterias', 'Joias e bijuterias', 1004, array['joias?', 'semijoias?', 'aneis', 'anel', 'colar(es)?', 'brincos?', 'pulseiras?', 'aliancas?', 'pingentes?', 'correntes?', 'piercing', 'tornozeleiras?', 'bijuterias?', 'gargantilha', 'choker', 'berloques?'], array['corrente (de transmissao|de moto|de bike|de motosserra|para motosserra|de aco|galvanizada|de elos)']),
  ('carteiras-cintos', 'Carteiras e cintos', 1005, array['carteiras?', 'cintos?', 'porta[- ]cartoes?', 'gravatas?', 'suspensorio', 'abotoadura'], array['cinto (de seguranca|paraquedista|lombar|abdominal|ortopedico|de posicionamento)']),
  ('bones-chapeus', 'Bonés, chapéus e lenços', 1006, array['bones?', 'bone', 'chapeus?', 'gorros?', 'toucas?', 'cachecol', 'cachecois', 'lencos?', 'echarpe', 'tiaras?', 'presilhas?', 'scrunchie', 'xuxinha', 'viseira (de )?(praia|feminina)', 'bandana'], array['toucas? (de natacao|descartavel|cirurgica|termica capilar|de cetim para cabelo)', 'lenco umedecido', 'lencos umedecidos'])
) as v(slug, name, so, kw, neg)
where r.path = 'acessorios'
on conflict do nothing;

update public.store_category_hints set category_id = (select id from public.categories where path = 'acessorios/oculos')
where store_key in ('eotica', 'oticas foto paulo') or store_key = (select public.norm_key(name) from public.stores where slug = 'eotica');
update public.store_category_hints set category_id = (select id from public.categories where path = 'acessorios/joias-bijuterias')
where store_key in ('casa das aliancas', 'aliancas imperiais br');

-- 2. Flores e Presentes
insert into public.categories (parent_id, slug, path, name, sort_order, priority, keywords, neg_keywords, store_keywords, require_parent)
values (null, 'flores-presentes', 'flores-presentes', 'Flores e Presentes', 15, 111,
  array['buques?', 'flores', 'rosas', 'orquideas?', 'girassois', 'girassol', 'arranjos? (de|com) (flores|rosas)', 'lirios?', 'tulipas?', 'cestas?( de cafe| de cha| de petiscos| presente| gourmet| de natal| da manha)?', 'cafe da manha', 'box presente', 'caixa presente', 'kit presente', 'cesta de natal'],
  array['artificia(l|is)', 'sementes?', 'adubos?', 'substrato', 'vaso vazio', 'livro', 'estampa', 'estampad[oa]', 'vestido', 'blusa', 'camiseta', 'perfume', 'body splash', 'sabonete', 'cesto', 'cesto de roupa', 'cesta de roupa', 'cesta organizadora', 'cesta de bicicleta', 'cesta (de )?basquete'],
  array['flores', 'flowers', 'gifts', 'giuliana'], false)
on conflict do nothing;

insert into public.categories (parent_id, slug, path, name, sort_order, priority, keywords, neg_keywords, require_parent)
select r.id, v.slug, 'flores-presentes/' || v.slug, v.name, v.so, 50, v.kw, '{}', false
from public.categories r,
(values
  ('flores', 'Flores e buquês', 1501, array['buques?', 'flores', 'rosas', 'orquideas?', 'girassois', 'girassol', 'arranjos?', 'lirios?', 'tulipas?', 'kokedama', 'suculentas?']),
  ('cestas', 'Cestas e cafés da manhã', 1502, array['cestas?', 'cafe da manha', 'box', 'caixa', 'kit presente', 'bau', 'baus', 'tabua'])
) as v(slug, name, so, kw)
where r.path = 'flores-presentes'
on conflict do nothing;

-- Giuliana Flores: dica fraca (6) para a raiz; vinho/espumante continua indo para Vinhos e Destilados
insert into public.store_category_hints (store_key, category_id, weight, exclusive)
select public.norm_key(s.name), c.id, 6, false
from public.stores s, public.categories c
where s.slug = 'giuliana-flores' and c.path = 'flores-presentes'
on conflict do nothing;

-- 3. Motos: "moto" solto pegava Moto g, Moto Buds; "baú" pegava cesta
update public.categories
set keywords = array_remove(keywords, 'moto'),
    neg_keywords = neg_keywords || array['motorola', 'moto g\d*', 'moto e\d*', 'moto edge', 'edge \d+', 'moto buds', 'razr', 'smartphone', 'celular', 'pelicula', 'cesta', 'chocolates?', 'petiscos?', 'candy', 'aconchego', 'presente', 'cafe']
where path = 'automotivo/motos-equipamentos' and not ('motorola' = any(neg_keywords));
update public.categories
set neg_keywords = neg_keywords || array['motorola', 'moto g\d*', 'moto edge', 'moto buds', 'smartphone', 'celular', 'cama', 'colchao', 'lencol', 'travesseiro', 'cesta', 'presente']
where path = 'automotivo' and not ('motorola' = any(neg_keywords));

-- 4. Anhanguera: instrumentos técnicos demais; ficam os 300 que mais saem
update public.stores set max_products = 300 where name ilike 'anhanguera%';

-- 5. Itens sem valor (serviços, taxas, cartões) e o resto das regras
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
    when public.norm(p_title) ~ '\m(garantia estendida|instalacao (refrigerador|lavadora|faixa|fogao|ar|cooktop|lava|micro|forno|secadora|purificador|coifa|depurador))'
      or public.norm(p_title) ~ '^(instalacao|assinatura (lavadora|geladeira|refrigerador|purificador|lava))\M'
      or public.norm(p_title) ~ '\m(gift ?card|cartao (presente|de presente)|vale[ -]presente|taxa de (entrega|servico|instalacao)|frete (gratis|expresso)? ?avulso|servico de (montagem|instalacao|entrega)|montagem de moveis|embalagem (para|de) presente|seguro (roubo|protecao|garantia)|protecao (contra roubo|de tela) (12|24) meses)\M'
         then 'servico'
    when public.norm(p_title) ~ '\mcapsulas?\M' and public.norm(p_title) ~ '\m(soda|tonica|pepsi|antarctica|agua de coco|guarana|refrigerante|cha gelado|cola)\M'
         then 'categoria'
    when public.norm(p_title) ~ '(w1\d{7}|3260\d{5}|6000000\d{2})'
      or public.norm(p_title) ~ '^(kit )?(placa (eletronica|potencia|interface|de (controle|potencia))|agitador|capa (do queimador|do evaporador|intermediaria do evaporador|traseira do evaporador)|adaptador e conector|filtro de agua interno|pressostato|termostato|resistencia de degelo|valvula solenoide|eletrobomba|rede eletrica|evaporador|gaxeta|queimador|injetor|dobradica|rele) '
      or (public.norm(p_title) ~ '\mpara (a |o )?(geladeira|refrigerador|freezer|frigobar|fogao|cooktop|forno|micro-?ondas|microondas|maquina de lavar|lavadora|lava.loucas|secadora|ar.condicionado|split|purificador|bebedouro|cervejeira|climatizador|depurador|coifa)'
          and public.norm(p_title) !~ '^(armario|tampo|balcao|paneleiro|gabinete|nicho|cozinha|kit cozinha|bancada|movel|bomba usb)')
         then 'peca'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude/medicamentos')
         and not public.is_otc(p_title) then 'receita'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude')
         and public.norm(p_title) ~ '\m(\d+ ?mg|comprimidos?|capsulas?|drageas?|ampolas?|injetavel|xarope|gotas)\M'
         and not public.is_otc(p_title) then 'receita'
    when (p_image is null or p_image = '' or p_image like '%noimage%')
         and p_created < now() - interval '2 days' then 'sem_foto'
  end;
$$;
revoke execute on function public.product_excluded_reason(text, bigint, bigint, text, timestamptz) from public, anon, authenticated;
grant execute on function public.product_excluded_reason(text, bigint, bigint, text, timestamptz) to service_role;

-- 6. Ordem (menu, faixa de categorias e home): tecnologia e eletro, depois beleza/moda/calçados/acessórios, Pet cedo
update public.categories c set sort_order = v.so
from (values
  ('celulares', 1), ('informatica', 2), ('games', 3), ('tv-audio', 4), ('eletrodomesticos', 5), ('eletroportateis', 6),
  ('beleza', 7), ('moda', 8), ('calcados', 9), ('acessorios', 10), ('pet', 11), ('livros', 12), ('casa-decoracao', 13),
  ('bebes-brinquedos', 14), ('flores-presentes', 15), ('vinhos-e-destilados', 16), ('esporte-fitness', 17),
  ('ferramentas', 18), ('automotivo', 19), ('saude', 20), ('bebidas-alimentos', 99)
) as v(slug, so)
where c.slug = v.slug and c.parent_id is null;

-- 7. Reclassificação: título + dica de categoria + loja da oferta mais barata (como na importação); grava só o que muda
create or replace function public.reclassify_products(p_roots text[] default null, p_limit int default 200000)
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
  where p_roots is null or p.root_category_id in (select id from public.categories where slug = any(p_roots))
  limit p_limit;

  update public.products p
  set category_id = r.cat, root_category_id = coalesce(c.parent_id, c.id), updated_at = now()
  from _rc r join public.categories c on c.id = r.cat
  where p.id = r.id and r.cat is not null and p.category_id is distinct from r.cat;
  get diagnostics n = row_count;
  return jsonb_build_object('avaliados', (select count(*) from _rc), 'mudaram', n);
end $$;
revoke execute on function public.reclassify_products(text[], int) from public, anon, authenticated;
grant execute on function public.reclassify_products(text[], int) to service_role;

-- Produtos que já estavam em acessórios passam a ter a raiz certa
update public.products p set root_category_id = c.id
from public.categories c
where c.path = 'acessorios' and p.category_id = c.id and p.root_category_id is distinct from c.id;
