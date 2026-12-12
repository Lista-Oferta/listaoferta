-- Natal 2026 (12/12/2026): botões de filtro rápido na faixa "Presentes de Natal" da home.
-- "Presentes para todos" = vitrine natal (20261212100000); aqui as 4 ocultas: natal-criancas, natal-eles, natal-elas, natal-casa.
-- Lojas foco (lojas-foco.json), 2 por tipo de presente na ordem de hit_terms, até 16.
with foco as (
  select array_agg(st.name order by st.name) as names from public.stores st where st.slug in (
    'samsung','oppo','kabum','adidas','centauro','fastshop','motorola','consul','friopecas','dafiti','c-a','natura','oboticario',
    'eudora','perfumaria-sumire','livrarias-curitiba','funko','giuliana-flores','lego','olympikus','jbl','asics','beleza-na-web',
    'cobasi','lenovo-rakuten','mobly-awin')
), roots as (
  select array(select c.slug from public.categories c where c.parent_id is null and not c.blocked) as slugs
), base_excl as (
  select '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,meia,meias,cadarco,palmilha,controle remoto,pulseira,livro,apostila}'::text[] as t
)
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select v.key, v.title, null, v.pos, true, false, roots.slugs, foco.names, '{}', v.minp, v.maxp, 16, 2, v.hits, base_excl.t || v.excl
from foco, roots, base_excl, (values
  ('natal-criancas', 'Para as crianças', 301, 50::numeric, 3000::numeric,
   array[
     '\mlego\M.*\m\d{5}\M',
     '^(console )?nintendo switch\M',
     '\m(jogo|game)\M.*\m(mario|pokemon|zelda|kirby|minecraft|sonic|lego)\M',
     '\mfunko\M.*\m(disney|pixar|pokemon|harry potter|stitch|marvel)\M',
     '\m(boneca|barbie|hot wheels|nerf|pelucia|carrinho de controle|patinete|bicicleta)\M',
     '^tenis\M.*\m(infantil|kids|juvenil)\M',
     '\m(camisa|camiseta)\M.*\m(infantil|kids|juvenil)\M',
     '\m(tablet|galaxy tab)\M',
     '\m(fone|headphone)\M.*\m(infantil|kids)\M'
   ],
   '{adulto,sexy,erotico,lingerie}'::text[]),
  ('natal-eles', 'Para eles', 302, 60::numeric, 4000::numeric,
   array[
     '\mperfume\M.*\m(masculino|homme|for him|pour homme|men)\M',
     '^tenis\M.*\mmasculino\M.*\m(adidas|nike|asics|olympikus|mizuno|puma)\M|^tenis\M.*\m(adidas|nike|asics|olympikus|mizuno|puma)\M.*\mmasculino\M',
     '\m(playstation 5|ps5|xbox series)\M',
     '^headset\M.*\mgamer\M',
     '\mcamisa\M.*\m(flamengo|corinthians|palmeiras|sao paulo|santos|gremio|internacional|vasco|cruzeiro|atletico|botafogo|fluminense|selecao|brasil)\M',
     '\m(jaqueta|moletom|camiseta|polo|bermuda)\M.*\mmasculin[oa]\M',
     '\m(smartwatch|galaxy watch|relogio)\M.*\m(masculino|46mm|44mm|47mm)\M',
     '\m(barbeador|aparador|maquina de cortar cabelo|cortador de cabelo)\M',
     '^(furadeira|parafusadeira|kit de ferramentas|jogo de ferramentas)\M',
     '^caixa de som\M.*\m(jbl|bluetooth)\M'
   ],
   '{infantil,kids,juvenil,bebe,feminino,feminina,mulher}'::text[]),
  ('natal-elas', 'Para elas', 303, 50::numeric, 3500::numeric,
   array[
     '\mperfume\M.*\m(feminino|femme|for her|pour femme|women)\M',
     '\m(kit|combo|estojo)\M.*\m(presente|natal)\M',
     '\m(paleta|batom|base liquida|base\M.*\mfps|mascara de cilios|corretivo|iluminador|blush)\M',
     '^(secador|escova secadora|chapinha|prancha|modelador|babyliss)\M',
     '^tenis\M.*\mfeminino\M.*\m(adidas|nike|asics|olympikus|mizuno|puma)\M|^tenis\M.*\m(adidas|nike|asics|olympikus|mizuno|puma)\M.*\mfeminino\M',
     '\m(bolsa|mochila feminina|carteira feminina)\M',
     '\m(vestido|blusa|cardigan)\M.*\mfeminin[oa]\M',
     '\m(smartwatch|galaxy watch|relogio)\M.*\m(feminino|40mm|41mm)\M',
     '\m(serum|hidratante facial|protetor solar facial|creme facial)\M',
     '\m(fone|earbuds?|galaxy buds)\M.*\m(bluetooth|sem fio|tws)\M'
   ],
   '{infantil,kids,juvenil,bebe,masculino,masculina,homem}'::text[]),
  ('natal-casa', 'Para a casa', 304, 60::numeric, 5000::numeric,
   array[
     '^(air fryer|fritadeira)\M',
     '^(cafeteira|maquina de cafe)\M|\m(nespresso|dolce gusto|tres coracoes)\M.*\mcafeteira\M',
     '\m(aspirador)\M.*\m(robo|vertical|portatil)\M|^robo aspirador\M',
     '^(arvore de natal|pisca pisca|enfeite de natal|bola de natal|guirlanda)\M|\m(arvore|enfeite|decoracao)\M.*\mnatal\M',
     '^(jogo de panelas|conjunto de panelas|panela eletrica|panela de pressao eletrica)\M',
     '^(liquidificador|batedeira|processador de alimentos|mixer|sanduicheira|grill)\M',
     '\m(smart tv|tv)\M.*\m(4k|uhd|qled|oled)\M',
     '^(poltrona|cadeira|mesa lateral|aparador|rack|luminaria|abajur|espelho)\M',
     '^(jogo de cama|edredom|cobertor|manta)\M',
     '\m(geladeira|refrigerador|lava e seca|lavadora|micro-ondas|micro ondas|forno eletrico)\M',
     '^(ventilador|climatizador|purificador)\M'
   ],
   '{infantil,kids,peca,filtro de agua refil,borracha,gaxeta,resistencia,termostato,placa,motor,dobradica}'::text[])
) as v(key, title, pos, minp, maxp, hits, excl)
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_price = excluded.max_price, max_items = excluded.max_items,
  per_category = excluded.per_category, hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms, position = excluded.position;

update public.home_sections set title = 'Presentes para todos' where key = 'natal';
