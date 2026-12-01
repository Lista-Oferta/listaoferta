-- Brinquedos com nome de eletro ("massinha liquidificador") não contam como campeões de venda
update public.home_sections set exclude_terms = exclude_terms || '{massinha,playdoh,play doh,play-doh,brinquedo,de brinquedo}'::text[] where key = 'ate-500';
