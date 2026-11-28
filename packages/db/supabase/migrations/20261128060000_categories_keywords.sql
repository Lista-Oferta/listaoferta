-- Variações no plural / em inglês que aparecem em nomes e segmentos de lojas
update public.categories set keywords = keywords || '{livrarias,entertainment}'::text[] where slug = 'livros';
update public.categories set keywords = keywords || '{esportes,esporte,bandeira}'::text[] where slug = 'esporte-fitness';
update public.categories set keywords = keywords || '{technology,informatica,water cooler,memoria,sodimm,udimm,ddr4,ddr5}'::text[] where slug = 'informatica';
update public.categories set keywords = keywords || '{ferramentas,abracadeira,calibre}'::text[] where slug = 'ferramentas';
update public.categories set keywords = keywords || '{health}'::text[] where slug = 'beleza';
update public.categories set keywords = keywords || '{food}'::text[] where slug = 'bebidas-alimentos';
