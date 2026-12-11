-- Vitrine da Beleza na Web com o que dá desejo (validação de 11/12/2026: vinha La Rive, fluido e combos de outras marcas):
-- perfumes importados de grife, cabelo profissional, secadores/chapinhas de marca e dermocosméticos conhecidos.
update public.home_sections
set hit_terms = array[
      '\mperfume\M.*\m(dior|chanel|carolina herrera|rabanne|paco rabanne|azzaro|lancome|armani|versace|prada|jean paul gaultier|yves saint laurent|ysl|hugo boss|calvin klein|montblanc|givenchy|valentino|mugler|kenzo|bvlgari|burberry|tommy hilfiger|diesel)\M',
      '\m(kerastase|redken|loreal professionnel|wella professionals|wella profissional|joico|senscience|truss)\M',
      '\m(secador|chapinha|prancha|escova secadora|modelador)\M.*\m(taiff|babyliss|gama|lizze|philips|wahl|mondial)\M',
      '\m(dior|chanel|carolina herrera|rabanne|azzaro|lancome|armani|versace|jean paul gaultier|yves saint laurent)\M.*\m(kit|coffret|conjunto)\M',
      '\m(la roche-posay|la roche posay|vichy|bioderma|avene|cerave|skinceuticals)\M',
      '\m(mac|benefit|fenty|too faced|urban decay|nars)\M'
    ],
    exclude_terms = exclude_terms || '{la rive,amend,eudora,quem disse berenice,niina secrets,boticario,natura}'::text[]
where key = 'marca-beleza-na-web';
