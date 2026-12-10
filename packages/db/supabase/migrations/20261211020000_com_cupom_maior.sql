-- /ofertas-com-cupom ganhou filtros (loja, categoria, busca na lista): vitrine oculta com-cupom
-- maior para cada loja e categoria ter produtos. A home usa só os 10 primeiros.
update public.home_sections set max_items = 160, per_category = 6 where key = 'com-cupom';
