-- =========================================================
-- 1) Topo: GTA 5 saiu do feed da KaBuM; a 2ª vaga vira um kit de teclado e mouse.
-- 2) "Ofertas KaBuM!" também com itens abaixo de R$ 500 (fones sem fio, periféricos, air fryer),
--    mantendo robô aspirador e os itens de destaque. O rodízio por categoria mistura baratos e caros.
-- =========================================================
update public.home_hero set
  label = 'Kit teclado e mouse',
  title_re = '\m(kit|combo) (de )?(teclado e mouse|mouse e teclado)\M|\m(teclado e mouse|mouse e teclado)\M',
  fallback_re = '\m(mouse|teclado) gamer\M',
  categories = '{}', min_price = 80, max_price = 800,
  exclude_re = '\m(capa|case|suporte|mousepad|mouse pad|refil|adaptador|cabo)\M'
where position = 2;

update public.home_sections set
  subtitle = 'Notebooks, celulares, fones, periféricos, games, air fryer e robô aspirador',
  categories = '{notebooks,smartphones,smartwatches,fones,audio,tvs,consoles,jogos-games,cadeiras-gamer,acessorios-gamer,perifericos,monitores,tablets,cameras-drones,cozinha-eletro,aspiradores,ar-ventilacao}',
  boost = '{notebook gamer,rtx,iphone,galaxy,ps5,playstation,xbox,nintendo,smart ?tv,headset,fone,tws,bluetooth,air ?fryer,robo aspirador,monitor gamer,kit teclado,mouse gamer,teclado mecanico,controle}',
  exclude_terms = '{tampa,tampas,kit reposicao,reposicao,refil,capa,capinha,pelicula,suporte,cabo,adaptador,filtro,mesa,para console,para nintendo,para playstation,para ps5,para xbox,dj,camera nintendo,interface de audio,mixer,controladora,mousepad,mouse pad,hub,pen drive,cartao de memoria,bateria,fonte,cooler,pasta termica,base de carregamento}',
  min_price = 80, per_category = 2, max_items = 16
where key = 'tecnologia';
