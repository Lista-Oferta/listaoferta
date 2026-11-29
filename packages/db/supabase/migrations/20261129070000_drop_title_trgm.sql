-- O índice de trigramas no título não é mais usado: a correção de digitação usa search_words
-- (dicionário) e a busca usa o tsvector. Ele deixava cada atualização de produto bem mais lenta.
drop index if exists public.products_title_norm_trgm;
