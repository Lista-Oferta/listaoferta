-- Mais itens técnicos/peças que a variedade de lojas trouxe para Moda e Casa
update public.home_sections set exclude_terms = exclude_terms || '{apicultura,worker,uniforme,jaleco,avental,protetor}'::text[] where key = 'moda';
update public.home_sections set exclude_terms = exclude_terms || '{prateleira,para freezer,copo,jarra,para portable,para blender,acessorio,acessorios,gaveta,borracha,puxador}'::text[] where key = 'casa';
