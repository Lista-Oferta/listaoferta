-- Correção de digitação só em palavras com 4+ letras: siglas curtas (gta, ps5, rtx) não são erro de digitação
-- ("gta 5" virava "gtx" e mostrava botas).
create or replace function public.correct_query(p_nq text) returns text
language sql stable
set search_path = public, extensions
as $$
  select nullif(string_agg(coalesce(
           (select sw.word from public.search_words sw
            where length(w) >= 4 and sw.word % w
            order by similarity(sw.word, w) desc, sw.ndoc desc
            limit 1), w), ' ' order by i), '')
  from unnest(regexp_split_to_array(p_nq, '[^a-z0-9]+')) with ordinality t(w, i)
  where w <> ''
$$;
