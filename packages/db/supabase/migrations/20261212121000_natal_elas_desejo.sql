-- "Para elas" (12/12/2026): itens de mais desejo e tíquete médio maior (R$ 120+): perfume importado, tênis lifestyle,
-- kits de presente femininos, óculos de sol de marca, AirPods/Galaxy Buds, Kindle, maquiagem, bolsa, smartwatch, cabelo.
update public.home_sections
set min_price = 120, max_price = 4000,
    hit_terms = array[
      '\mperfume\M.*\m(carolina herrera|good girl|lancome|la vie est belle|idole|dior|j.?adore|rabanne|olympea|fame|armani|si passione|my way|ysl|yves saint laurent|libre|black opium|jean paul gaultier|scandal|divine|chanel|valentino|prada|gucci|burberry|kenzo|givenchy|mugler|angel)\M',
      '^tenis\M.*\m(samba|campus|gazelle|superstar|handball spezial|sl 72|forum|stan smith|dunk|air force|air max|onitsuka|mexico 66|japan s)\M',
      '\m(kit|estojo|coffret)\M.*\m(presente|natal)\M.*\m(egeo dolce|floratta|lily|liz|cuide-se bem|glamour|imensi|siage|una|ekos|feminin[oa])\M',
      '\moculos de sol\M.*\m(ray-ban|ray ban|oakley|prada|vogue|chilli beans)\M',
      '\m(galaxy buds|airpods)\M',
      '\m(kindle|e-reader)\M',
      '\m(paleta|batom|base liquida|corretivo|po compacto|blush|iluminador)\M',
      '^bolsa\M',
      '\m(galaxy watch|smartwatch)\M.*\m(40mm|41mm|42mm|feminino)\M',
      '^(secador|escova secadora|modelador|chapinha|prancha)\M'
    ],
    exclude_terms = '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,infantil,kids,juvenil,bebe,masculino,masculina,homem,homme,for him,pour homme,dia dos pais,malbec,kaiak,quasar,mochila,pulseira}'::text[]
where key = 'natal-elas';
