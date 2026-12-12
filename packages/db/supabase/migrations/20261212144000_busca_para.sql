-- Busca: "para" no fim da busca não desliga a regra de acessório; produto infantil/brinquedo perde posição quando a busca não pede criança (notebook → notebook de verdade antes do de brinquedo)
create or replace function public.search_title_bonus(t text, qwords text[], nq text)
returns real
language plpgsql immutable
as $$
declare
  tt    text[] := array_remove(regexp_split_to_array(t, '[^a-z0-9]+'), '');
  i     int;
  pos   int;
  head  text := tt[1];
  bonus real := 0;
  pen   real := 0;
  alt   text;
begin
  if coalesce(cardinality(qwords), 0) = 0 then
    return 0;
  end if;
  for i in 1 .. least(coalesce(cardinality(tt), 0), 12) loop
    if exists (select 1 from unnest(qwords) q where tt[i] like q || '%') then
      pos := i;
      exit;
    end if;
  end loop;
  bonus := case when pos is null then 0 when pos = 1 then 0.5 when pos = 2 then 0.4 when pos = 3 then 0.3 when pos <= 5 then 0.15 else 0 end;

  if head is not null and not exists (select 1 from unnest(qwords) q where head like q || '%' or q like head || '%') then
    if head ~ '^(capas?|capinhas?|case|cases|peliculas?|tampas?|cabos?|carregador(es)?|adaptador(es)?|suportes?|base|bases|dock|refil|refis|reservatorio|filtros?|escovas?|formas?|cestos?|grip|skins?|adesivos?|protetor(es)?|estojos?|pulseiras?|baterias?|fontes?|mangueiras?|sacos?|pecas?|lentes?|alcas?|correias?|bolsas?|capas)$' then
      pen := 0.7;
    elsif head ~ '^(controles?|volantes?|pedais|headsets?|jogos?|cameras?|kit|kits|cartao|cartoes|arandelas?|luminarias?|plafons?|lustres?|abajur|chaveiros?|canecas?|camisetas?|pijamas?|adesivos?|quadros?|posters?)$' then
      pen := 0.25;
    end if;
  end if;

  -- "para PS5", "compatível com iPhone": é acessório do que foi buscado
  if nq !~ '\m(para|compativel)\M\s+[a-z0-9]' then
    alt := array_to_string(qwords, '|');
    if t ~ ('\m(para|p|compativel com|compativel)\M[^a-z0-9]+([a-z0-9]+[^a-z0-9]+){0,3}(' || alt || ')') then
      pen := greatest(pen, 0.5);
    end if;
  end if;
  -- brinquedo/infantil só quando a busca pede ("notebook" não traz notebook de brinquedo primeiro)
  if nq !~ '\m(infantil|infantis|crianca|criancas|kids|brinquedos?|bebe|menino|menina|juvenil)\M'
     and t ~ '\m(infantil|infantis|brinquedos?|de brinquedo|kids|baby|bebe|minigame)\M' then
    pen := pen + 0.3;
  end if;
  return bonus - pen;
end $$;
