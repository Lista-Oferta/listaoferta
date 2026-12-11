-- Beleza na Web escreve "Ginza Shiseido Eau de Parfum - Perfume Feminino" (marca antes de "perfume"): perfume de grife em 1º.
update public.home_sections
set hit_terms = array['\m(dior|chanel|carolina herrera|rabanne|azzaro|lancome|armani|versace|prada|jean paul gaultier|yves saint laurent|ysl|hugo boss|calvin klein|montblanc|givenchy|valentino|mugler|kenzo|bvlgari|burberry|shiseido|narciso rodriguez|dolce|gabbana)\M.*\m(eau de parfum|eau de toilette|parfum|perfume)\M']
                || hit_terms,
    exclude_terms = exclude_terms || '{intima,intimas,intimo,desodorante}'::text[]
where key = 'marca-beleza-na-web';
