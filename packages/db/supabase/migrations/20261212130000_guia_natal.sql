-- Guia de presentes de Natal 2026 (/blog/natal, 12/12/2026).
-- public.gift_guide_ideas: cada ideia ("Para o gamer", "Para mulheres atletas"...) com quem ganha (persona), buscas em ordem
-- de prioridade (hit_terms), faixa de preço, lojas (slugs; vazio = todas) e categorias (slugs; vazio = todas liberadas).
-- refresh_gift_guide('natal') faz UMA passada no catálogo e grava home_cache 'guide:natal' (a página lê só essa chave).
-- pg_cron a cada 3 h. Edite as ideias pelo Table Editor; o resultado aparece na próxima execução.

create table if not exists public.gift_guide_ideas (
  key            text primary key,
  guide          text not null default 'natal',
  persona        text not null check (persona in ('ele', 'ela', 'crianca', 'casa', 'pet', 'leitor')),
  label          text not null,
  emoji          text,
  position       int not null default 0,
  hit_terms      text[] not null,
  exclude_terms  text[] not null default '{}',
  min_price      numeric not null default 40,
  max_price      numeric not null default 6000,
  store_slugs    text[] not null default '{}',
  category_slugs text[] not null default '{}',
  max_items      int not null default 8,
  alcohol        boolean not null default false,
  active         boolean not null default true
);
alter table public.gift_guide_ideas enable row level security;
revoke all on public.gift_guide_ideas from anon, authenticated;

-- lojas foco (packages/db/taxonomy/lojas-foco.json)
create or replace function public.gift_foco() returns text[] language sql immutable as $$
  select array['samsung','oppo','kabum','adidas','centauro','fastshop','motorola','consul','friopecas','dafiti','c-a','natura',
    'oboticario','eudora','perfumaria-sumire','livrarias-curitiba','funko','giuliana-flores','lego','olympikus','jbl','asics',
    'beleza-na-web','cobasi','lenovo-rakuten','mobly-awin']
$$;

truncate public.gift_guide_ideas;
insert into public.gift_guide_ideas (key, persona, label, emoji, position, hit_terms, exclude_terms, min_price, max_price, store_slugs, category_slugs, alcohol) values
-- PARA ELE
('ele-gamer', 'ele', 'Para o gamer', '🎮', 10, array[
  '\m(playstation 5|ps5)\M.*\m(console|slim|pro|digital)\M|^console\M.*\m(playstation|ps5|xbox series)\M',
  '^headset\M.*\mgamer\M', '\mcontrole\M.*\m(dualsense|xbox|ps5)\M', '^(mouse|teclado)\M.*\mgamer\M',
  '^cadeira\M.*\mgamer\M', '^monitor\M.*\mgamer\M', '^jogo\M.*\m(ps5|xbox series)\M'],
  '{infantil,kids,lego}', 80, 6000, gift_foco(), '{}', false),
('ele-atleta', 'ele', 'Para homens atletas', '🏃', 11, array[
  '^tenis\M.*\m(nimbus|kayano|novablast|superblast|adizero|ultraboost|supernova|corre|pegasus|vomero|gel)\M',
  '\m(smartwatch|relogio)\M.*\m(garmin|polar|amazfit|galaxy watch|moto watch|esportivo)\M',
  '\mfone\M.*\m(esportivo|sport|open|conducao ossea)\M',
  '\m(camiseta|bermuda|shorts|regata)\M.*\m(corrida|running|treino|dry)\M',
  '\m(mochila|garrafa)\M.*\m(adidas|asics|stanley|nike|olympikus)\M'],
  '{feminino,feminina,mulher,infantil,kids,juvenil}', 80, 4000, gift_foco(), '{}', false),
('ele-torcedor', 'ele', 'Para o torcedor', '⚽', 12, array[
  '\mcamisa\M.*\m(selecao brasileira|cbf|brasil)\M',
  '\m(camisa|camiseta)\M.*\m(flamengo|corinthians|palmeiras|sao paulo|santos|gremio|internacional|vasco|cruzeiro|atletico mineiro|botafogo|fluminense|bahia|fortaleza)\M',
  '^chuteira\M', '^bola\M.*\m(futebol|campo|society|futsal)\M',
  '\m(jaqueta|moletom|agasalho|blusao)\M.*\m(flamengo|corinthians|palmeiras|sao paulo|internacional|gremio|selecao brasileira)\M'],
  '{feminino,feminina,infantil,kids,juvenil,italia,colombia,argentina,alemanha,espanha,mexico,japao,belgica,franca,inglaterra,holanda,uruguai,chile,peru,estados unidos,real madrid,barcelona,manchester,juventus,arsenal,bayern,milan,boca juniors,river plate}',
  60, 2000, gift_foco(), '{}', false),
('ele-perfume', 'ele', 'Para quem ama perfume', '✨', 13, array[
  '\mperfume\M.*\m(sauvage|bleu de chanel|212 vip|1 million|one million|invictus|eros|acqua di gio|stronger with you|le male|ultra male|y edp|club de nuit|asad|ferrari|azzaro|carolina herrera|rabanne|armani|versace|montblanc|hugo boss|antonio banderas)\M',
  '\m(kit|estojo|combo)\M.*\m(malbec|kaiak|quasar|egeo man|essencial|homem|uomini|masculin[oa])\M',
  '\mperfume\M.*\mmasculino\M'],
  '{feminino,feminina,femme,for her,pour femme,infantil,kids}', 80, 2500, gift_foco(), '{}', false),
('ele-churrasco', 'ele', 'Para o rei do churrasco', '🔥', 14, array[
  '\mchurrasqueira\M', '\mkit churrasco\M',
  '\m(faca|faqueiro|jogo de facas|kit facas|kit de facas)\M.*\m(churrasco|chef|tramontina|inox|carne)\M',
  '\mcervejeira\M', '\mtabua\M.*\m(churrasco|carne)\M', '\m(espeto|espetos|grelha|avental)\M.*\m(churrasco|inox)\M'],
  '{infantil,kids,peca,resistencia,termostato,gaxeta}', 50, 6000, gift_foco() || array['brastemp','mobly','tramontina'], '{}', false),
('ele-drinks', 'ele', 'Para quem aprecia um bom drink', '🥃', 15, array[
  '^(whisky|whiskey)\M', '^gin\M', '^vinho\M.*\m(reserva|gran reserva|malbec|cabernet|carmenere|tannat)\M',
  '\m(kit|estojo)\M.*\m(whisky|gin|vinho)\M', '^cachaca\M', '\m(copo|copos|tacas|decanter)\M.*\m(whisky|vinho|gin)\M'],
  '{sem alcool,cerveja,chope,energetico,refrigerante,suco,cor vinho}', 50, 3000, array['wine','giuliana-flores','mobly-awin','mobly'], '{}', true),
('ele-tech', 'ele', 'Para o tecnológico', '📱', 16, array[
  '\mgalaxy (s\d|z fold|z flip)', '\mmoto (edge|razr)\M|\moppo (reno|find)\M',
  '\m(galaxy buds|airpods)\M|\mfone\M.*\m(cancelamento de ruido|tws)\M',
  '^caixa de som\M.*\m(jbl|bluetooth)\M', '\m(galaxy watch|apple watch|smartwatch)\M',
  '\mnotebook\M.*\m(gamer|i7|ryzen 7|galaxy book|ultra)\M'],
  '{infantil,kids,feminino}', 200, 9000, gift_foco(), '{}', false),
('ele-estilo', 'ele', 'Para o estiloso', '😎', 17, array[
  '^tenis\M.*\m(samba|campus|gazelle|superstar|handball spezial|sl 72|forum|stan smith|dunk|air force|air max|jordan|japan s|onitsuka)\M',
  '\moculos de sol\M.*\m(ray-ban|ray ban|oakley|prada|chilli beans)\M',
  '\mrelogio\M.*\m(masculino|technos|orient|casio|seiko|condor|mondaine)\M',
  '\m(jaqueta|moletom|polo|camisa)\M.*\mmasculin[oa]\M', '\m(carteira|cinto)\M.*\m(couro|masculin[oa])\M'],
  '{feminino,feminina,mulher,infantil,kids,juvenil,flamengo,corinthians,palmeiras,selecao}', 80, 3000, gift_foco(), '{}', false),
('ele-faz-tudo', 'ele', 'Para o faz-tudo', '🛠️', 18, array[
  '^(furadeira|parafusadeira)\M', '\m(kit|jogo|maleta)\M.*\mferramentas\M',
  '^(lavadora de alta pressao|lavadora alta pressao|lavadora de pressao)\M', '^(serra|esmerilhadeira|tupia|lixadeira)\M',
  '\maspirador\M.*\m(automotivo|carro|portatil)\M'],
  '{infantil,brinquedo,kids}', 80, 3000, gift_foco() || array['tramontina','ferramentas-kennedy'], '{}', false),
-- PARA ELA
('ela-perfume', 'ela', 'Para quem ama perfume', '🌸', 20, array[
  '\mperfume\M.*\m(carolina herrera|good girl|lancome|la vie est belle|idole|dior|j.?adore|rabanne|olympea|fame|armani|si passione|my way|ysl|yves saint laurent|libre|black opium|jean paul gaultier|scandal|divine|chanel|valentino|prada|gucci|burberry|givenchy|mugler|angel)\M',
  '\m(kit|estojo|coffret)\M.*\m(presente|natal)\M.*\m(egeo dolce|floratta|lily|liz|glamour|imensi|siage|una|ekos|feminin[oa])\M',
  '\mperfume\M.*\mfeminino\M'],
  '{masculino,masculina,homme,for him,pour homme,infantil,kids,malbec,kaiak,quasar}', 80, 2500, gift_foco(), '{}', false),
('ela-make', 'ela', 'Para a apaixonada por maquiagem', '💄', 21, array[
  '\mpaleta\M.*\m(sombra|sombras|multifuncional)\M', '\mbatom\M', '\mbase\M.*\m(liquida|fps|cobertura)\M',
  '\m(kit|combo)\M.*\m(make|maquiagem|batom|paleta)\M', '\m(corretivo|iluminador|blush|po compacto|mascara de cilios)\M',
  '\m(pinceis|kit de pinceis)\M'],
  '{infantil,kids,refil}', 40, 1000, gift_foco(), '{}', false),
('ela-cabelo', 'ela', 'Para cuidar dos cabelos', '💇‍♀️', 22, array[
  '^secador\M', '^(escova secadora|escova rotativa|modelador|babyliss)\M', '^(chapinha|prancha)\M',
  '\m(kit|combo)\M.*\m(kerastase|wella|loreal professionnel|redken|truss|brae|siage|joico|lowell)\M',
  '\m(mascara|shampoo|oleo|serum)\M.*\m(kerastase|wella|redken|truss|brae)\M'],
  '{infantil,kids,refil,masculino}', 50, 3000, gift_foco(), '{}', false),
('ela-atleta', 'ela', 'Para mulheres atletas', '🏃‍♀️', 23, array[
  '^tenis\M.*\mfeminino\M.*\m(nimbus|kayano|novablast|superblast|adizero|ultraboost|supernova|corre|pegasus|gel)\M|^tenis\M.*\m(nimbus|kayano|novablast|superblast|adizero|ultraboost|supernova|corre|pegasus|gel)\M.*\mfeminino\M',
  '\m(legging|top|bermuda|shorts|regata|jaqueta)\M.*\m(feminin[oa])\M.*\m(adidas|asics|olympikus|nike|alto giro|live)\M|\m(legging|top)\M.*\m(adidas|asics|nike)\M',
  '\m(smartwatch|galaxy watch|relogio)\M.*\m(40mm|41mm|42mm|feminino|esportivo)\M',
  '\m(mochila|garrafa|bolsa)\M.*\m(adidas|asics|stanley|nike)\M'],
  '{masculino,masculina,homem,infantil,kids,juvenil}', 60, 3000, gift_foco(), '{}', false),
('ela-fashion', 'ela', 'Para a fashionista', '👜', 24, array[
  '^tenis\M.*\m(samba|campus|gazelle|superstar|handball spezial|sl 72|forum|stan smith|dunk|air force|air max|japan s|onitsuka)\M',
  '^bolsa\M', '\moculos de sol\M.*\m(ray-ban|ray ban|oakley|prada|vogue|chilli beans)\M',
  '\mrelogio\M.*\mfeminino\M', '\m(vestido|jaqueta|cardigan|blazer)\M.*\mfeminin[oa]\M'],
  '{masculino,masculina,homem,infantil,kids,juvenil,mochila}', 80, 3000, gift_foco(), '{}', false),
('ela-tech', 'ela', 'Para a conectada', '🎧', 25, array[
  '\m(galaxy buds|airpods)\M', '\mgalaxy z flip\M|\mmoto razr\M', '\m(kindle|e-reader)\M',
  '\mgalaxy watch\M.*\m(40mm|41mm|42mm)\M', '\m(tablet|galaxy tab)\M', '^caixa de som\M.*\mjbl\M.*\m(go|clip|flip)\M'],
  '{infantil,kids,capa,pelicula}', 150, 8000, gift_foco(), '{}', false),
('ela-skincare', 'ela', 'Para quem ama skincare', '🧴', 26, array[
  '\mserum\M.*\m(facial|vitamina c|retinol|hialuronico|niacinamida)\M', '\m(hidratante facial|creme facial|creme anti)',
  '\mprotetor solar\M.*\m(facial|fps)\M', '\mkit\M.*\m(skincare|skin care|facial|cuidados com a pele)\M',
  '\m(agua micelar|tonico facial|esfoliante facial)\M', '\m(la roche|vichy|cerave|avene|principia|sallve|creamy|neutrogena)\M'],
  '{infantil,kids,refil,capilar,masculino}', 40, 800, gift_foco(), '{}', false),
('ela-mimos', 'ela', 'Mimos até R$ 250', '🎀', 27, array[
  '\m(kit|combo|estojo)\M.*\m(presente|natal)\M', '\m(body splash|hidratante corporal|locao)\M.*\m(kit|presente)\M',
  '\m(necessaire|bolsa)\M.*\m(boticario|eudora|natura)\M'],
  '{masculino,masculina,homem,infantil,kids,malbec,kaiak,quasar,dia dos pais}', 40, 250, gift_foco(), '{}', false),
-- PARA CRIANÇAS
('cri-lego', 'crianca', 'Para pequenos construtores', '🧱', 30, array[
  '\mlego\M.*\m(city|friends|star wars|technic|minecraft|ninjago|marvel|harry potter|disney|duplo|creator|speed|super mario|sonic)\M',
  '\mlego\M.*\m\d{4,5}\M'],
  '{livro,caneca,camiseta,chaveiro,lampada,luminaria}', 50, 3000, '{}', '{}', false),
('cri-gamer', 'crianca', 'Para o gamer mirim', '🕹️', 31, array[
  '^(console )?nintendo switch\M|^console\M.*\mswitch\M',
  '\m(jogo|game)\M.*\m(mario|pokemon|zelda|kirby|minecraft|sonic|lego|just dance)\M',
  '\mcontrole\M.*\m(switch|joy-con|pro controller)\M', '\m(fone|headset)\M.*\m(infantil|kids)\M'],
  '{capa,case,pelicula,adulto}', 60, 4000, gift_foco(), '{}', false),
('cri-brinquedos', 'crianca', 'Bonecas, bonecos e carrinhos', '🧸', 32, array[
  '\m(barbie|boneca)\M', '\m(hot wheels|carrinho de controle|pista)\M',
  '\mfunko\M.*\m(disney|pixar|pokemon|stitch|marvel|harry potter)\M', '\mpelucia\M', '\mnerf\M',
  '\mboneco\M.*\m(marvel|homem aranha|batman|sonic|dinossauro|stitch)\M'],
  '{cachorro,caes,gato,pet,adulto,sexy,livro,fantasia adulto}', 50, 1500, '{}', '{}', false),
('cri-esporte', 'crianca', 'Para a criança que ama esporte', '⚽', 33, array[
  '^tenis\M.*\m(infantil|kids|juvenil)\M', '^chuteira\M.*\m(infantil|juvenil|kids)\M',
  '\m(camisa|camiseta|conjunto)\M.*\m(infantil|juvenil|kids)\M', '^(patinete|bicicleta|skate|patins)\M', '^bola\M'],
  '{adulto,masculino adulto}', 50, 2000, gift_foco() || array['toymania','candide'], '{}', false),
('cri-teen', 'crianca', 'Para adolescentes', '🎧', 34, array[
  '\m(fone|headphone)\M.*\mjbl\M', '^caixa de som\M.*\m(jbl|go|clip|flip)\M', '\m(tablet|galaxy tab)\M',
  '\m(smartwatch|galaxy watch|relogio inteligente)\M', '^tenis\M.*\m(samba|campus|superstar|forum|air force)\M',
  '\mmochila\M.*\m(adidas|nike|jansport)\M'],
  '{capa,pelicula}', 100, 2500, gift_foco(), '{}', false),
('cri-livros', 'crianca', 'Livros para os pequenos', '📖', 35, array[
  '\m(diario de um banana|turma da monica|pequeno principe|dog man|mundo bita|peppa|patrulha canina|bluey|ursinho pooh)\M',
  '\m(harry potter|percy jackson|minecraft)\M'],
  '{caderno,planner,agenda,album,figurinha,colorir,adesivo,funko,lego,camiseta,caneca}', 20, 500, '{}', array['livros'], false),
-- PARA A CASA
('casa-cozinha', 'casa', 'Para quem ama cozinhar', '🍳', 40, array[
  '^(air fryer|fritadeira)\M', '^batedeira\M.*\mplanetaria\M', '\m(jogo|conjunto)\M.*\mpanelas\M',
  '^(panela eletrica|panela de pressao eletrica|multicooker)\M', '^(liquidificador|processador de alimentos|mixer)\M',
  '^(forno eletrico|micro-ondas|micro ondas)\M'],
  '{peca,resistencia,termostato,gaxeta,borracha,jarra avulsa,tampa}', 80, 4000, gift_foco() || array['brastemp','tramontina'], '{}', false),
('casa-cafe', 'casa', 'Para os amantes de café', '☕', 41, array[
  '\m(cafeteira|maquina de cafe)\M.*\m(nespresso|dolce gusto|tres|oster|gaggia|delonghi|expresso|espresso)\M',
  '\mmoedor\M.*\mcafe\M', '\mcapsulas\M.*\m(nespresso|dolce gusto|tres)\M', '\m(xicaras|jogo de xicaras|canecas)\M', '^cafeteira\M'],
  '{peca,refil,filtro}', 40, 4000, gift_foco() || array['brastemp','mobly'], '{}', false),
('casa-smart', 'casa', 'Casa inteligente', '🤖', 42, array[
  '\m(robo aspirador|aspirador robo|aspirador de po robo)\M', '^echo\M.*\malexa\M',
  '\m(lampada|tomada)\M.*\m(inteligente|smart|wi-fi|wifi)\M', '\mfechadura\M.*\m(digital|eletronica)\M',
  '\mcamera\M.*\m(seguranca|wi-fi|wifi)\M', '\maspirador\M.*\m(vertical|sem fio)\M'],
  '{peca,refil,filtro,escova lateral}', 60, 6000, gift_foco(), '{}', false),
('casa-cinema', 'casa', 'Cinema em casa', '🍿', 43, array[
  '\m(smart tv|tv)\M.*\m(oled|neo qled|mini led|qled)\M', '\m(smart tv|tv)\M.*\m(4k|uhd)\M', '\msoundbar\M', '\mprojetor\M', '\mhome theater\M'],
  '{suporte de parede,controle remoto,cabo}', 300, 12000, gift_foco(), '{}', false),
('casa-brindar', 'casa', 'Para brindar', '🥂', 44, array[
  '^(espumante|champagne)\M', '^vinho\M', '\madega\M', '\m(tacas|jogo de tacas)\M', '\mkit\M.*\m(vinho|espumante)\M'],
  '{sem alcool,cerveja,armario,balcao,cozinha compacta,cor vinho,suco}', 50, 5000, gift_foco() || array['wine','brastemp','mobly'], '{}', true),
('casa-natal', 'casa', 'Decoração de Natal', '🎄', 45, array[
  '^arvore de natal\M|\marvore\M.*\mnatal\M', '\m(pisca pisca|pisca-pisca|cordao de luz|fio de fada)\M',
  '\m(bola|bolas|enfeite|enfeites|kit)\M.*\mnatal\M', '\m(guirlanda|papai noel|presepio)\M', '\mlego\M.*\mnatal\M',
  '\m(toalha|jogo americano|caminho de mesa|almofada)\M.*\mnatal\M'],
  '{fantasia adulto,roupa,pijama,livro}', 30, 2000, '{}', '{}', false),
('casa-conforto', 'casa', 'Conforto e aconchego', '🛋️', 46, array[
  '^(jogo de cama|edredom|cobertor|manta|kit cobre leito)\M', '^(poltrona|puff|pufe)\M',
  '\mtravesseiro\M.*\m(nasa|viscoelastico|pluma)\M', '^(roupao|robe)\M', '\m(difusor|vela aromatica|aromatizador)\M', '^(luminaria|abajur)\M'],
  '{infantil,berco,pet,cachorro,gato}', 60, 3000, gift_foco() || array['mobly'], '{}', false),
-- PARA PETS
('pet-cao', 'pet', 'Para cachorros', '🐶', 50, array[
  '\m(cama|caminha|almofada)\M.*\m(cachorro|caes|pet)\M', '\m(brinquedo|mordedor|bolinha|pelucia)\M.*\m(cachorro|caes)\M',
  '\m(peitoral|guia|coleira)\M.*\m(cachorro|caes)\M', '\m(roupa|roupinha|moletom|bandana|capa de chuva)\M.*\m(cachorro|caes|pet)\M',
  '\m(comedouro|bebedouro)\M.*\m(cachorro|caes)\M', '\mcasinha\M.*\m(cachorro|caes)\M'],
  '{cirurgica,cirurgico,antiparasitaria,antipulgas,carrapato,dermatologica,atopivet,vet life,racao,areia,tapete higienico,gato,gatos,roedores,aves}', 40, 1500, array['cobasi','mobly','mobly-awin','petz','petlove'], '{}', false),
('pet-gato', 'pet', 'Para gatos', '🐱', 51, array[
  '\marranhador\M', '\mfonte\M.*\m(gato|gatos|pet)\M', '\m(toca|cama|caminha|rede)\M.*\m(gato|gatos)\M',
  '\m(brinquedo|varinha|ratinho|bolinha)\M.*\m(gato|gatos)\M', '\m(caixa de transporte|bolsa de transporte)\M'],
  '{cirurgica,antiparasitaria,antipulgas,dermatologica,racao,areia,sache,roedores,aves}', 40, 1500, array['cobasi','mobly','mobly-awin','petz','petlove'], '{}', false),
('pet-passeio', 'pet', 'Passeio e viagem', '🦮', 52, array[
  '\m(caixa de transporte|bolsa de transporte|mochila de transporte)\M', '\mguia\M.*\m(retratil|elastica|cachorro|caes)\M',
  '\mpeitoral\M', '\m(bebedouro portatil|garrafa)\M.*\m(pet|cachorro|caes)\M', '\m(cinto de seguranca|cadeirinha)\M.*\m(pet|cachorro|caes)\M'],
  '{cirurgica,antiparasitaria,antipulgas,racao,areia,roedores,aves,humano}', 40, 1500, array['cobasi','mobly','mobly-awin','petz','petlove'], '{}', false),
-- PARA LEITORES
('lei-sagas', 'leitor', 'Sagas e fantasia', '🐉', 60, array[
  '\mharry potter\M', '\m(jogos vorazes|amanhecer na colheita|cantiga dos passaros)\M', '\m(senhor dos aneis|o hobbit|silmarillion)\M',
  '\mpercy jackson\M', '\m(cronicas de narnia|duna)\M', '\m(quarta asa|chama de ferro|corte de espinhos|trono de vidro)\M'],
  '{caderno,planner,agenda,album,figurinha,colorir,adesivo,funko,lego,camiseta,caneca,varinha,quebra-cabeca,quebra cabeca,jogo de tabuleiro,pelucia,poster}', 25, 1500, '{}', array['livros'], false),
('lei-crescer', 'leitor', 'Para crescer e prosperar', '📈', 61, array[
  '\mhabitos atomicos\M', '\mpsicologia financeira\M', '\mpai rico\M', '\mmais esperto que o diabo\M',
  '\mhomem mais rico da babilonia\M', '\m(mindset|poder do habito|sutil arte|essencialismo|comece pelo porque)\M', '\mcafe com deus pai\M'],
  '{caderno,planner,agenda,album,colorir,adesivo,camiseta,caneca}', 20, 500, '{}', array['livros'], false),
('lei-romances', 'leitor', 'Romances que todo mundo ama', '💕', 62, array[
  '\m(e assim que acaba|comeca com a gente)\M', '\mverity\M', '\mcolleen hoover\M', '\memily henry\M',
  '\m(mira no amor|princesa desastrada|biblioteca da meia.noite|teto para dois|um dia)\M'],
  '{caderno,planner,agenda,album,colorir,adesivo,camiseta,caneca}', 20, 500, '{}', array['livros'], false),
('lei-classicos', 'leitor', 'Clássicos para ter na estante', '🏛️', 63, array[
  '\m1984\M', '\mpequeno principe\M', '\m(dom casmurro|memorias postumas)\M', '\morgulho e preconceito\M',
  '\m(hora da estrela|cem anos de solidao|revolucao dos bichos|o alquimista)\M', '\m(torto arado|tudo e rio)\M'],
  '{caderno,planner,agenda,album,colorir,adesivo,camiseta,caneca,cadê voce raposa}', 20, 500, '{}', array['livros'], false),
('lei-kindle', 'leitor', 'Para ler em qualquer lugar', '📲', 64, array[
  '\mkindle\M', '\me-reader\M', '\m(galaxy tab|tablet)\M', '\mluminaria\M.*\mleitura\M'],
  '{capa,pelicula,infantil}', 60, 4000, '{}', '{}', false);

create or replace function public.refresh_gift_guide(p_guide text default 'natal') returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '240s'
as $$
declare
  base_excl text[] := '{capa,capinha,pelicula,suporte para,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,meia,meias,cadarco,palmilha,pulseira para,apostila,garantia,ebook,e-book,audiobook}';
  out jsonb;
begin
  with ideas as (
    select i.*,
           coalesce((select array_agg(st.name) from public.stores st where st.slug = any(i.store_slugs)), '{}') as names,
           '\m(' || array_to_string(array(select public.norm(t) from unnest(base_excl || i.exclude_terms) t), '|') || ')\M' as excl_re
    from public.gift_guide_ideas i
    where i.guide = p_guide and i.active
  ),
  prods as (
    select p.id, p.slug, p.title, p.store_names, p.min_price, p.max_price, p.offer_count, p.discount_pct, p.image_url,
           p.attrs ? 'marca' as has_brand, c.name as cat_name, c.slug as cat_slug, coalesce(rc.slug, c.slug) as root_slug,
           public.norm(p.title) as nt
    from public.products p
    join public.categories c on c.id = p.category_id
    left join public.categories rc on rc.id = p.root_category_id
    where p.offer_count > 0 and p.min_price >= 20
      and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
      and coalesce(p.discount_pct, 0) <= 85
      and not c.blocked and not coalesce(rc.blocked, false)
  ),
  cand as (
    select i.key, i.max_items, x.*, h.hit_idx,
           coalesce(least(x.discount_pct, 30), 0) + least(x.offer_count, 6) * 8
             + case when cardinality(x.store_names) > 1 then 20 + least(cardinality(x.store_names), 5) * 4 else 0 end
             + case when x.has_brand then 10 else 0 end as score
    from ideas i
    join prods x on x.min_price between i.min_price and i.max_price
      and (cardinality(i.store_slugs) = 0 or x.store_names && i.names)
      and (cardinality(i.category_slugs) = 0 or x.cat_slug = any(i.category_slugs) or x.root_slug = any(i.category_slugs))
    cross join lateral (select min(t.n) as hit_idx from unnest(i.hit_terms) with ordinality t(re, n) where x.nt ~ t.re) h
    where h.hit_idx is not null and x.nt !~ i.excl_re
  ),
  dedup as (
    select distinct on (key, left(nt, 28)) * from cand order by key, left(nt, 28), score desc
  ),
  ranked as (
    select d.*,
           row_number() over (partition by key, hit_idx order by score desc) as rn_hit,
           row_number() over (partition by key, case when cardinality(store_names) = 1 then store_names[1] else 'multi:' || id::text end order by score desc) as rn_store
    from dedup d
  ),
  pick as (
    select r.*, row_number() over (partition by key order by (rn_store > 2), rn_hit, hit_idx, score desc) as ord
    from ranked r
  )
  select jsonb_build_object('updatedAt', now(), 'ideas', coalesce(jsonb_agg(jsonb_build_object(
           'key', i.key, 'persona', i.persona, 'label', i.label, 'emoji', i.emoji, 'alcohol', i.alcohol,
           'products', coalesce((
             select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                      'id', k.id, 'slug', k.slug, 'title', k.title, 'category', k.cat_name, 'root', k.root_slug,
                      'stores', to_jsonb(k.store_names), 'minPrice', k.min_price, 'maxPrice', k.max_price,
                      'offerCount', k.offer_count, 'discountPct', k.discount_pct, 'imageUrl', k.image_url)) order by k.ord)
             from pick k where k.key = i.key and k.ord <= i.max_items), '[]'::jsonb))
         order by i.position), '[]'::jsonb))
    into out
  from ideas i;

  insert into public.home_cache (key, data, updated_at) values ('guide:' || p_guide, out, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_gift_guide(text) from public, anon, authenticated;
grant execute on function public.refresh_gift_guide(text) to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'refresh-gift-guide';
select cron.schedule('refresh-gift-guide', '40 */3 * * *', $c$set statement_timeout = 0; select public.refresh_gift_guide('natal')$c$);
