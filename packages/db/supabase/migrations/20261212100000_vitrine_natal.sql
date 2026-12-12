-- Vitrine oculta "natal" (12/12/2026): faixa "Presentes de Natal" na home, logo abaixo do topo, até 25/12
-- (a data de saída fica no site: apps/web/src/lib/seasonal.ts). Só lojas foco (lojas-foco.json), presentes de
-- marca de R$ 60 a R$ 3.500, 2 por tipo, na ordem de hit_terms (Samsung em 1º, prioridade total).
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'natal', 'Presentes de Natal', 'Ideias de presente das grandes marcas, com o menor preço comparado entre as lojas.', 300, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       (select array_agg(st.name order by st.name) from public.stores st where st.slug in (
         'samsung','oppo','kabum','adidas','centauro','fastshop','motorola','consul','friopecas','dafiti','c-a','natura','oboticario',
         'eudora','perfumaria-sumire','livrarias-curitiba','funko','giuliana-flores','lego','olympikus','jbl','asics','beleza-na-web',
         'cobasi','lenovo-rakuten','mobly-awin')),
       '{}', 60, 3500, 16, 2,
       array[
         '\mgalaxy (watch|buds)',
         '\m(kit|combo|estojo)\M.*\m(presente|natal)\M',
         '\mperfume\M.*\m(carolina herrera|paco rabanne|rabanne|azzaro|dior|lancome|armani|calvin klein|jean paul gaultier|hugo boss|lattafa|antonio banderas|ralph lauren|montblanc|bvlgari|givenchy|kenzo|moschino|ferrari)\M',
         '\m(fone|headphone|earbuds?)\M.*\m(bluetooth|sem fio|tws|wireless)\M',
         '^tenis\M.*\m(adidas|nike|asics|olympikus)\M',
         '\mlego\M.*\m\d{5}\M',
         '\mfunko\M.*\m(natal|star wars|harry potter|marvel)\M',
         '^headset\M.*\mgamer\M',
         '^(console|video ?game)\M',
         '^caixa de som\M.*\m(jbl|bluetooth)\M',
         '^(secador|escova secadora|chapinha|prancha|modelador)\M',
         '^(air fryer|fritadeira)\M'
       ],
       '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,infantil,kids,juvenil,bebe,meia,meias,cadarco,palmilha,controle remoto,pulseira,livro}'::text[]
on conflict (key) do update set title = excluded.title, subtitle = excluded.subtitle, active = true, in_chips = false,
  categories = excluded.categories, stores = excluded.stores, min_price = excluded.min_price, max_price = excluded.max_price,
  max_items = excluded.max_items, per_category = excluded.per_category, hit_terms = excluded.hit_terms,
  exclude_terms = excluded.exclude_terms, position = excluded.position;
