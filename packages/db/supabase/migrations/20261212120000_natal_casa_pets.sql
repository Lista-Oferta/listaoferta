-- Natal 2026 (12/12/2026): "Para a casa" só com itens de grande desejo (TV, air fryer, robô aspirador, espumante/vinho,
-- cafeteira expresso, enfeites, adega, soundbar, Alexa, lava-louças, taças) e nova vitrine "Para os pets" (natal-pets).
-- Casa: lojas foco + Wine e Brastemp (bebida com aviso 18+ na faixa). Pets: lojas foco (Cobasi, Mobly), sem itens médicos.
update public.home_sections
set stores = (select array_agg(st.name order by st.name) from public.stores st where st.slug in (
      'samsung','oppo','kabum','adidas','centauro','fastshop','motorola','consul','friopecas','dafiti','c-a','natura','oboticario',
      'eudora','perfumaria-sumire','livrarias-curitiba','funko','giuliana-flores','lego','olympikus','jbl','asics','beleza-na-web',
      'cobasi','lenovo-rakuten','mobly-awin','wine','brastemp')),
    min_price = 60, max_price = 7000,
    hit_terms = array[
      '\m(smart tv|tv)\M.*\m(4k|uhd|qled|oled|neo qled|mini led)\M',
      '^(air fryer|fritadeira)\M',
      '\m(robo aspirador|aspirador robo|aspirador de po robo|robo de limpeza)\M',
      '^(espumante|champagne|vinho)\M',
      '\m(cafeteira|maquina de cafe)\M.*\m(expresso|espresso|nespresso|dolce gusto|oster|tres)\M',
      '^(arvore de natal|pisca pisca|enfeite de natal|bola de natal|guirlanda)\M|\m(arvore|enfeite|decoracao)\M.*\mnatal\M',
      '\madega\M',
      '\msoundbar\M',
      '^echo\M.*\malexa\M',
      '\m(lava-loucas|lava loucas)\M',
      '\m(jogo de tacas|tacas)\M.*\m(vinho|champagne|espumante|cristal)\M'
    ],
    exclude_terms = '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,infantil,kids,filtro,borracha,gaxeta,resistencia,termostato,placa,motor,dobradica,sem alcool,cerveja,combo}'::text[]
where key = 'natal-casa';

insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'natal-pets', 'Para os pets', null, 305, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       (select array_agg(st.name order by st.name) from public.stores st where st.slug in ('cobasi','mobly','mobly-awin','petz','petlove')),
       '{}', 40, 1500, 16, 2,
       array[
         '\m(cama|caminha|almofada)\M.*\m(pet|cachorro|caes|gato|gatos)\M',
         '\marranhador\M',
         '\mbrinquedo\M.*\m(pet|cachorro|caes|gato|gatos)\M|\m(mordedor|bolinha|pelucia)\M.*\m(cachorro|caes|pet|gato)\M',
         '\m(fonte|bebedouro|comedouro)\M.*\m(pet|cachorro|caes|gato|gatos)\M',
         '\m(peitoral|guia|coleira)\M.*\m(pet|cachorro|caes|gato)\M',
         '\m(roupa|roupinha|moletom|fantasia|bandana)\M.*\m(pet|cachorro|caes|gato)\M',
         '\m(caixa de transporte|bolsa de transporte|mochila de transporte)\M',
         '\m(casinha|toca)\M.*\m(cachorro|caes|gato|gatos)\M'
       ],
       '{pos-cirurgica,cirurgica,cirurgico,antiparasitaria,antipulgas,carrapato,dermatologica,atopivet,vet life,roedores,roedor,aves,passaro,adotados,medicamento,remedio,racao,areia,tapete higienico}'::text[]
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_price = excluded.max_price, max_items = excluded.max_items,
  per_category = excluded.per_category, hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms, position = excluded.position;
