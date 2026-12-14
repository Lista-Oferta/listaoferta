-- Cerveja fora de Vinhos e Destilados também sai do catálogo (achado na auditoria de SEO de 14/12/2026:
-- "Cesta Cerveja Parabéns na Caixa" da Giuliana Flores estava em Flores e Presentes e no sitemap).
-- Vale na próxima limpeza do catálogo (catalog_rules, a cada 6 h). Função copiada de 20261211140000 com 1 regra a mais.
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
    -- cerveja fora de Vinhos e Destilados (ex.: "Cesta Cerveja Parabéns" da Giuliana Flores em Flores e Presentes);
    -- acessório (copo, caneca, abridor, cervejeira) e livro ficam
    when p_root is distinct from 17
         and public.norm(p_title) ~ '\m(cervejas?|chopp?|beer)\M'
         and public.norm(p_title) !~ '\m(copos?|canecas?|tacas?|abridor(es)?|cervejeira|camisetas?|chaveiros?|quadros?|porta|baldes?|placas?|petisqueira|tulipa|growler vazio)\M'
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
