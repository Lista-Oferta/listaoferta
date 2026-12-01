-- Moda: itens mal classificados (assento sanitário, capas de eletrônicos)
update public.home_sections set exclude_terms = exclude_terms || '{assento,sanitario,capa,capinha,case,ledger,celular,notebook,tablet}'::text[] where key = 'moda';
