-- =========================================================
-- Personas (quem mais compra) → "Destaques": 3 produtos por persona, intercalados no site (lib/home.ts).
-- Cada persona é uma vitrine oculta (in_chips = false) com tipos de produto em ordem de prioridade (hit_terms).
-- Base: definição do time + dados públicos (50+ lideram compras online em 2024; beleza é a categoria que mais cresce).
-- =========================================================
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, hit_terms, exclude_terms, min_price, max_price, per_category, max_items)
values
  ('persona-ela-30', 'Para ela, 30 anos', 'Beleza, cabelo, tênis de marca e tecnologia do dia a dia', 80, true, false,
   '{cabelos,cuidados-pessoais,maquiagem,pele-corpo,perfumes,tenis,acessorios-moda,smartwatches,fones,audio}',
   array[
     '\m(chapinha|prancha (alisadora|de cabelo)|escova secadora|secador de cabelo|modelador)\M',
     '\mtenis\M.*\m(nike|adidas|puma|asics|mizuno|olympikus|fila|vans|new balance|skechers)\M.*\mfeminino\M|\mtenis\M.*\mfeminino\M.*\m(nike|adidas|puma|asics|mizuno|olympikus|fila|vans|new balance|skechers)\M',
     '^(perfume|deo colonia|body splash)\M|\meau de (parfum|toilette)\M',
     '\m(kit|paleta|base|batom|mascara|serum|hidratante|protetor solar)\M',
     '\m(smartwatch|smart watch|amazfit|galaxy watch|apple watch)\M',
     '\mfone\M.*\m(bluetooth|tws|sem fio)\M',
     '\m(bolsa|mochila feminina|carteira feminina)\M'
   ],
   '{refil,peca,pecas,reposicao,capa,capinha,pelicula,suporte,tampa,masculino,infantil,pet}', 40, 900, 1, 3),

  ('persona-gamer', 'Para ele, gamer (23 a 40)', 'Jogos, consoles e periféricos gamer', 81, true, false,
   '{games,jogos-games,consoles,acessorios-gamer,cadeiras-gamer,perifericos,monitores}',
   array[
     '^jogo\M.*\m(ps5|playstation|xbox|switch)\M',
     '\m(console|playstation 5|ps5 pro|xbox series|nintendo switch)\M',
     '^headset\M.*\mgamer\M|^headset gamer\M',
     '^mouse gamer\M',
     '^teclado (mecanico|gamer)\M',
     '^(controle|dualsense)\M',
     '^cadeira gamer\M',
     '^monitor gamer\M'
   ],
   '{refil,peca,pecas,reposicao,capa,capinha,pelicula,suporte,tampa,tampas,case,cabo,adaptador,gift card,cartao presente,mousepad,mouse pad}', 80, 5000, 1, 3),

  ('persona-ela-50', 'Para ela, 50+', 'Livros, roupas e eletro para a casa', 82, true, false,
   '{literatura,negocios-autoajuda,religiao,vestidos-macacoes,blusas-camisetas,casacos,cozinha-eletro,aspiradores,cama-mesa-banho,cozinha-utilidades}',
   array[
     '\m(air ?fryer|fritadeira (eletrica|sem oleo))',
     '^livro\M|\m(romance|biografia|autoajuda|devocional)\M|^box\M',
     '^vestido\M',
     '^(blusa|camisa|bata|cardigan|casaco|jaqueta)\M',
     '\m(liquidificador|batedeira|cafeteira|panela eletrica|multiprocessador|aspirador)\M',
     '\m(jogo de cama|edredom|manta|toalha)\M',
     '^panela\M|\mjogo de panelas\M'
   ],
   '{refil,peca,pecas,reposicao,tampa,tampas,infantil,masculino,menino,menina,para nutribullet,para liquidificador,copo,jarra}', 30, 2500, 1, 3),

  ('persona-ele-30-50', 'Para ele, 30 a 50', 'Eletro, carro, ferramentas e tênis de marca', 83, true, false,
   '{cozinha-eletro,aspiradores,geladeiras,lavadoras,tvs,acessorios-auto,ferramentas-eletricas,ferramentas-manuais,tenis,smartwatches}',
   array[
     '\m(smart ?tv|televisao)\M',
     '\m(aspirador|lavadora|geladeira|refrigerador|micro-?ondas|air ?fryer)\M',
     '\m(compressor de ar|aspirador automotivo|central multimidia|camera de re|kit ferramentas automotivo|carregador veicular|som automotivo)\M',
     '\m(furadeira|parafusadeira|serra|esmerilhadeira|lavadora de alta pressao|kit de ferramentas|jogo de chaves)\M',
     '\mtenis\M.*\m(nike|adidas|puma|asics|mizuno|olympikus|fila|new balance|under armour)\M.*\mmasculino\M|\mtenis\M.*\mmasculino\M.*\m(nike|adidas|puma|asics|mizuno|olympikus|fila|new balance|under armour)\M',
     '\m(smartwatch|smart watch|amazfit|galaxy watch|garmin)\M'
   ],
   '{refil,peca,pecas,reposicao,tampa,tampas,capa,capinha,pelicula,suporte,feminino,infantil,broca,disco,lamina,bateria,prateleira,gaveta,borracha,filtro}', 80, 4000, 1, 3)
on conflict (key) do update set
  title = excluded.title, subtitle = excluded.subtitle, active = excluded.active, in_chips = excluded.in_chips,
  categories = excluded.categories, hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms,
  min_price = excluded.min_price, max_price = excluded.max_price, per_category = excluded.per_category, max_items = excluded.max_items;

-- "Destaques": vitrine dos botões montada no site a partir das 4 personas (sem produtos próprios aqui).
-- 1º Destaques, 2º Ofertas KaBuM!, depois Até R$ 500 e as demais.
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, max_items)
values ('destaques', 'Destaques do dia', '3 escolhas para cada perfil: ela 30, gamer, ela 50+ e ele 30 a 50', 0, true, true, '{}', 1)
on conflict (key) do update set title = excluded.title, subtitle = excluded.subtitle, position = 0, active = true, in_chips = true, categories = '{}';
update public.home_sections set position = 1 where key = 'tecnologia';
update public.home_sections set position = 2 where key = 'ate-500';
