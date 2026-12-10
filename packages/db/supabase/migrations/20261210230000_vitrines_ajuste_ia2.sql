-- 2ª revisão das vitrines (validação com IA): itens fora do tema que ainda apareciam.
update public.home_sections set hit_terms = array[
  '\m(perfume|eau de parfum|eau de toilette|parfum|elixir)\M', '\m(colonia|deo colonia|desodorante colonia)\M', '\m(edp|edt)\M'
] where key = 'perfumes';

update public.home_sections set exclude_terms = exclude_terms || '{reservatorio,aparador,chute,punch,industrial,compativel}'::text[]
where key = 'eletro';

update public.home_sections set exclude_terms = exclude_terms || '{pebble,escritorio}'::text[]
where key = 'gamer';

update public.home_sections set exclude_terms = exclude_terms || '{meiao,squeeze,sqeeze,garrafa,creme,base liquida,corretivo,mochila,top,reservatorio,compativel}'::text[]
where key = 'com-cupom';
