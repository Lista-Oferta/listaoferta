-- Capa: só a do queimador/evaporador (não pegar capa de celular)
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


select cron.schedule('limpar-pecas-3', '* * * * *', $job$set statement_timeout = 0; select public.catalog_rules(); select public.refresh_home_cache(); select public.refresh_home_curation(); select cron.unschedule('limpar-pecas-3');$job$);
