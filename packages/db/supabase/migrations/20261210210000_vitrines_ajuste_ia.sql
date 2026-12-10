-- Revisão das vitrines novas (validação com IA, 10/12/2026): tira o que não é "produto desejado"
-- (peças, livros técnicos, itens em categoria errada) e a vitrine "Casa" sai dos botões.

update public.home_sections set active = false, in_chips = false where key = 'casa';

update public.home_sections set exclude_terms = exclude_terms || '{pasta,bolsa,mochila,maleta,sleeve,capa para}'::text[]
where key = 'celulares-notebooks';

update public.home_sections set exclude_terms = exclude_terms || '{body,modelador,soco,aparador de soco,luva,saco de pancada,sensor,placa,controle eletronico,caixa controle,condensadora}'::text[]
where key = 'eletro';

update public.home_sections set exclude_terms = exclude_terms || '{bolsa,pistola,termica,kids,infantil,lancador}'::text[]
where key = 'gamer';

update public.home_sections set exclude_terms = exclude_terms || '{baby,bebe,creme,propolis,condicionador,shampoo,mascara,oleo,locao,sabonete liquido}'::text[]
where key = 'perfumes';

-- Produtos com cupom: só categorias de desejo (sem livros técnicos e ferramentas) e sem peças de reposição
update public.home_sections set
  categories = array_remove(array_remove(array_remove(categories, 'livros'), 'literatura'), 'ferramentas-eletricas'),
  exclude_terms = exclude_terms || '{motor,condensadora,controle eletronico,caixa controle,para maquina,para lavadora,para geladeira,para refrigerador,placa,resistencia,compressor,valvula,sensor,borracha,carregador de bateria,codigo,anotado,texto de}'::text[]
where key = 'com-cupom';

-- Vitrines das marcas: mesmas peças fora
update public.home_sections set
  exclude_terms = exclude_terms || '{motor,condensadora,controle eletronico,caixa controle,para maquina,para lavadora,para geladeira,para refrigerador,placa,resistencia,compressor,valvula,sensor,borracha,kit reposicao}'::text[]
where key like 'marca-%';
