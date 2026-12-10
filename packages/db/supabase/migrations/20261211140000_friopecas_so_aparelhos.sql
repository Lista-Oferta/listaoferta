-- Friopeças só com aparelhos (pedido do dono): material técnico de refrigeração sai em qualquer loja,
-- e o que não for eletrodoméstico/eletroportátil/ar-condicionado da Friopeças sai uma vez (bloqueado 180 dias)
create or replace function public.is_hvac_part(p_title text) returns boolean
language sql immutable
set search_path = public
as $$
  select public.norm(p_title) ~ '^(kit )?(compressor|isolante|valvula|conjunto manifold|manifold|mangueira manifold|bomba de vacuo|gas (hfc|refrigerante|freon)|capacitor|curva de cobre|tubo de cobre|uniao de cobre|luva de cobre|cotovelo de cobre|alargador|ferramenta|kit ferramentas refrigeracao|cortador de tubo|curvador|flangeador|motor ventilador|cortina de ar|filtro secador|serpentina|condensadora avulsa|suporte (para )?condensadora|controle remoto universal|pressostato|termostato|contatora|rele|sensor|placa|helice|ventoinha|vareta de solda|solda|fluido|oleo para compressor|detector de vazamento|vacuometro|balanca de gas|recolhedora)\M'
$$;
revoke execute on function public.is_hvac_part(text) from public, anon, authenticated;
grant execute on function public.is_hvac_part(text) to service_role;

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
      or (public.is_hvac_part(p_title) and public.norm(p_title) ~ '\m(r22|r410a?|r404a?|r134a?|r32|btu|tr|vix|armaflex|refrigeracao|split|condensador|compressor|cobre|manifold|freon|vacuo|exaustor|freezer|refrigerador|geladeira|lavadora|ar condicionado|mf|uf)\M')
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

-- Friopeças: fica só o que começa com um aparelho
select public.offers_bulk_delete(array(
  select o.id from public.offers o join public.stores s on s.id = o.store_id join public.products p on p.id = o.product_id
  where s.slug = 'friopecas'
    and public.norm(p.title) !~ '^(ar.condicionado|split|refrigerador|geladeira|freezer|frigobar|fogao|cooktop|forno|micro.?ondas|lavadora|lava e seca|maquina de lavar|lava.loucas|secadora|cervejeira|adega|bebedouro|purificador|climatizador|ventilador|circulador|coifa|depurador|aspirador|ferro|air ?fryer|fritadeira|liquidificador|batedeira|cafeteira|panela|chaleira|sanduicheira|torradeira|processador|mixer|multiprocessador|grill|umidificador|desumidificador|aquecedor|cortador de cabelo|secador|chapinha|escova|barbeador|lavadora de alta pressao|robo aspirador|smart ?tv|tv)'
), 'peca', 180);
