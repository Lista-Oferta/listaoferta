-- "Para eles" (12/12/2026): desejo do brasileiro, PlayStation 5 em 1º; camisa só da Seleção Brasileira e de times
-- brasileiros (nada de seleção de outro país). "Para a casa": tira móvel que pegou "adega" (armário/balcão de cozinha).
update public.home_sections
set min_price = 120, max_price = 6000,
    hit_terms = array[
      '\m(playstation 5|ps5)\M.*\m(console|slim|pro|digital|edicao)\M|^console\M.*\m(playstation|ps5)\M',
      '\mperfume\M.*\m(sauvage|bleu de chanel|212 vip|1 million|one million|invictus|eros|acqua di gio|stronger with you|le male|ultra male|la nuit de l.?homme|y edp|club de nuit|asad|antonio banderas|hugo boss|ferrari|azzaro|carolina herrera|rabanne|dior|armani|jean paul gaultier|versace|montblanc)\M',
      '^tenis\M.*\m(samba|campus|gazelle|superstar|handball spezial|sl 72|forum|stan smith|dunk|air force|air max|jordan|onitsuka|japan s|nimbus|kayano|ultraboost)\M',
      '\m(camisa|camiseta)\M.*\m(selecao brasileira|cbf|brasil|flamengo|corinthians|palmeiras|sao paulo|santos|gremio|internacional|vasco|cruzeiro|atletico mineiro|atletico-mg|botafogo|fluminense|bahia|fortaleza|sport)\M',
      '^headset\M.*\mgamer\M',
      '\m(kit churrasco|churrasqueira|faca do chef|kit facas)\M',
      '\m(galaxy watch|smartwatch|relogio)\M.*\m(44mm|45mm|46mm|47mm|masculino)\M',
      '^caixa de som\M.*\m(jbl|bluetooth)\M',
      '\m(barbeador|oneblade|aparador de (pelos|barba)|maquina de cortar cabelo)\M',
      '\m(jaqueta|moletom|polo)\M.*\mmasculin[oa]\M',
      '^(furadeira|parafusadeira|kit de ferramentas|jogo de ferramentas)\M'
    ],
    exclude_terms = '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,infantil,kids,juvenil,bebe,feminino,feminina,mulher,femme,for her,lego,pulseira,controle remoto,italia,colombia,argentina,alemanha,espanha,mexico,japao,belgica,franca,inglaterra,holanda,uruguai,chile,peru,estados unidos,real madrid,barcelona,manchester,juventus,arsenal,bayern,milan,boca juniors,river plate}'::text[]
where key = 'natal-eles';

update public.home_sections
set exclude_terms = exclude_terms || '{armario,balcao,cozinha compacta,gabinete}'::text[]
where key = 'natal-casa';
