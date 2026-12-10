-- Lista de venda livre: vitaminas e probióticos de marca ("15.000 UI", "Ômega", "UFC") também ficam.
create or replace function public.is_otc(p_title text)
returns boolean
language sql immutable
set search_path = public
as $$
  select public.norm(p_title) !~ '(injetavel|ampola|seringa)'
     and public.norm(p_title) ~ (
       '\m(dipirona|novalgina|paracetamol|tylenol|ibuprofeno|advil|alivium|aspirina|acido acetilsalicilico|dorflex|neosaldina|doril|anador|buscopan'
    || '|benegrip|resfenol|cimegripe|coristina|multigrip|naldecon|vick|strepsils|benalet|ambroxol|mucosolvan|acetilcisteina|fluimucil|bromexina|guaifenesina'
    || '|eno|sal de fruta|sonrisal|estomazil|luftal|simeticona|epocler|engov|gaviscon|mylanta|omeprazol|dramin|dimenidrinato|floratil|tamarine|lacto purga'
    || '|loratadina|claritin|fexofenadina|allegra'
    || '|soro fisiologico|sorine|rinosoro|maresis|neosoro|lavagem nasal|colirio moura brasil|lacrima|systane|lubrificante ocular'
    || '|nebacetin|bepantol|hipoglos|gelol|salonpas|cataflam emulgel|diclofenaco gel|merthiolate|cicatricure|dermodex'
    || '|albendazol|mebendazol|vermifugo'
    || '|vitamina|polivitaminico|multivitaminico|omega|probiotico|ufc|suplemento|colageno|magnesio|zinco|calcio|neutrofer|addera|d3|\d[\d.]* ?ui'
    || '|teste de gravidez|preservativo|termometro|curativo|esparadrapo|band aid|gaze)\M'
     );
$$;

