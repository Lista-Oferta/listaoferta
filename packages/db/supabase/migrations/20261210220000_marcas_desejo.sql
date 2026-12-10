-- Vitrines das marcas só com produtos desejados (validação com IA, 10/12/2026):
-- hit_terms = tipos campeões de cada marca, em ordem de prioridade (sem acessório, peça ou brinde).
-- KaBuM! e adidas usam as vitrines próprias (tecnologia/adidas) no site; aqui ficam como reserva.

update public.home_sections s set hit_terms = v.hits, min_price = v.minp,
  exclude_terms = s.exclude_terms || v.excl
from (values
  ('marca-kabum', 150, array[
     '\m(notebook|macbook)\M', '\m(smartphone|iphone|galaxy s)\M', '\m(console|playstation|ps5|xbox series|nintendo switch)\M',
     '\mheadset\M', '\mmouse gamer\M', '\mteclado mecanico\M', '\mmonitor gamer\M', '\mcadeira gamer\M',
     '\msmart tv\M', '\m(airpods|fone de ouvido)\M', '\m(apple watch|smartwatch)\M', '\m(ipad|tablet)\M'],
   '{case,capa,pelicula,suporte,cabo,carregador,placa,filtro linha,workstation}'::text[]),
  ('marca-adidas', 150, array[
     '^tenis\M.*\m(samba|gazelle|campus|superstar|forum|handball spezial|sl 72|stan smith)\M',
     '^tenis\M.*\m(ultraboost|adizero|supernova|duramo|runfalcon|response|adistar)\M',
     '^chuteira\M', '\mcamisa\M.*\m(\d\d/\d\d|torcedor|jogador)\M', '\m(jaqueta|corta vento)\M', '\m(moletom|blusao|agasalho)\M', '^tenis\M'],
   '{infantil,kids,juvenil,bebe,meiao,munhequeira,pochete}'::text[]),
  ('marca-centauro', 150, array[
     '^tenis\M.*\m(nike|adidas|new balance|asics|mizuno|puma|on running|olympikus)\M', '^chuteira\M',
     '\mcamisa\M.*\m(\d\d/\d\d|torcedor|jogador)\M', '\m(jaqueta|corta vento)\M', '\m(smartwatch|relogio)\M', '^tenis\M'],
   '{infantil,kids,juvenil,bebe,meiao,munhequeira,creatina,whey,suplemento,shorts saia,maio}'::text[]),
  ('marca-fastshop', 250, array[
     '\m(iphone|smartphone)\M', '\m(notebook|macbook)\M', '\msmart tv\M', '\m(lava e seca|lavadora|maquina de lavar|geladeira|refrigerador)\M',
     '\m(air fryer|airfryer|fritadeira)\M', '\m(cafeteira|nespresso|espresso)\M', '\m(robo aspirador|aspirador)\M',
     '\m(caixa de som|partybox|soundbar)\M', '\mar condicionado\M', '\m(apple watch|ipad)\M'],
   '{pulseira,carregador,garrafa,cabo,capa,pelicula,teclado sem fio,mouse sem fio}'::text[]),
  ('marca-motorola', 150, array[
     '\m(razr|edge)\M', '\m(smartphone|moto g)\M', '\m(fone|earbuds|buds)\M', '\mmoto tag\M', '\mbaba eletronica\M'],
   '{case,capa,carregador,base carregador,pelicula}'::text[]),
  ('marca-dafiti', 120, array[
     '^tenis\M', '\mvestido\M', '\mbolsa\M', '\m(jaqueta|casaco|blazer)\M', '\mrelogio\M', '\m(sandalia|bota)\M', '\mcalca\M'],
   '{infantil,kids,bebe,pijama,meia}'::text[]),
  ('marca-natura', 60, array[
     '\m(kaiak|essencial|luna|humor|ekos frescor|biografia|homem)\M.*\m(colonia|parfum|deo parfum)\M',
     '\m(perfume|colonia|eau de parfum|deo parfum)\M', '\m(presente|kit)\M', '\m(tododia|hidratante)\M'],
   '{necessaire,bolsa,massageador,protetor solar,corretivo,mamae e bebe,infantil}'::text[]),
  ('marca-oboticario', 60, array[
     '\m(malbec|lily|egeo|floratta|quasar|zaad|coffee|glamour|liz|uomini|arbo)\M',
     '\m(perfume|colonia|eau de parfum|desodorante colonia)\M', '\m(presente|kit)\M', '\mmake b\M'],
   '{infantil,baby,bebe,roupao,necessarie,necessaire,porta perfume,porta-perfume,pedra,massageador,casa 214}'::text[]),
  ('marca-eudora', 50, array[
     '\m(perfume|colonia|eau de parfum|desodorante colonia|deluxe|kiss me|instance|club 6|la victoria|diva)\M',
     '\m(presente|kit)\M', '\msiage\M.*\m(kit|combo)\M', '\mniina secrets\M'],
   '{organizador,massageador,infantil}'::text[]),
  ('marca-perfumaria-sumire', 100, array[
     '\m(perfume|eau de parfum|eau de toilette|edp|edt|parfum|elixir)\M', '\m(kit|presente)\M'],
   '{amostra,miniatura,decant,body splash,talco,lenco,depilacao}'::text[]),
  ('marca-livrarias-curitiba', 40, array[
     '\mbox\M', '\m(harry potter|tolkien|senhor dos aneis|percy jackson|game of thrones)\M', '\mcapa dura\M',
     '\m(manga|marvel|batman|superman|spawn|dc)\M', '\mbiblia\M'],
   '{codigo,anotado,manual,didatico,apostila,vade mecum,concurso,texto de,legislacao}'::text[])
) as v(key, minp, hits, excl)
where s.key = v.key;
