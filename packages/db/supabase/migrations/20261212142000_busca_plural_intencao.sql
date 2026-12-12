-- Busca (12/12/2026, 2ª parte), a partir das buscas reais sem resultado (search_log):
-- 1) plural: "perfumes femininos" não achava "perfume feminino" (o prefixo "perfumes:*" não casa com "perfume");
--    cada palavra no plural ganha a forma no singular (perfumes→perfume, televisoes→televisao, cooleres→cooler...);
-- 2) palavras de intenção que nunca estão no título (barato, promoção, bom, melhor, importado, de, para...) são ignoradas,
--    a não ser que a busca só tenha elas;
-- 3) sinônimos novos (fragrância = perfume, colônia, notebook/celular baratos etc.).

create table if not exists public.search_stopwords (word text primary key);
alter table public.search_stopwords enable row level security;
revoke all on public.search_stopwords from anon, authenticated;

insert into public.search_stopwords (word) values
  ('barato'),('barata'),('baratos'),('baratas'),('baratinho'),('baratinha'),
  ('promocao'),('promocoes'),('promo'),('oferta'),('ofertas'),('desconto'),('descontos'),('liquidacao'),('friday'),
  ('bom'),('boa'),('bons'),('boas'),('melhor'),('melhores'),('otimo'),('otima'),('custo'),('beneficio'),
  ('importado'),('importada'),('importados'),('importadas'),('original'),('originais'),
  ('preco'),('precos'),('menor'),('mais'),('comprar'),('compra'),('loja'),('lojas'),('online'),('frete'),('gratis'),
  ('de'),('da'),('do'),('das'),('dos'),('para'),('pra'),('com'),('sem'),('e'),('o'),('a'),('os'),('as'),
  ('um'),('uma'),('uns'),('umas'),('em'),('no'),('na'),('nos'),('nas'),('ate'),('ou'),('que'),('reais'),('r')
on conflict do nothing;

insert into public.search_synonyms (term, synonyms) values
  ('fragrancia', array['perfume','colonia']),
  ('fragrancias', array['perfume','colonia']),
  ('colonia', array['perfume','colonia']),
  ('perfume', array['colonia'])
on conflict (term) do update set synonyms = excluded.synonyms;

-- Formas no singular de uma palavra (só as que mudam): perfumes→perfume, televisoes→televisao, cooleres→cooler...
create or replace function public.singular_forms(w text)
returns text[]
language sql immutable
as $$
  select array_remove(array[
    case when length(w) > 3 and w ~ 's$' and w !~ '(ss|us|is)$' then left(w, -1) end,
    case when length(w) > 4 and w ~ '(r|z|l)es$' then left(w, -2) end,
    case when length(w) > 4 and w ~ '(oes|aes)$' then left(w, -3) || 'ao' end,
    case when length(w) > 4 and w ~ 'ais$' then left(w, -3) || 'al' end,
    case when length(w) > 4 and w ~ 'eis$' then left(w, -3) || 'el' end,
    case when length(w) > 3 and w ~ 'ns$' then left(w, -2) || 'm' end
  ], null)
$$;

create or replace function public.build_search_query(p_q text)
returns tsquery
language plpgsql stable
set search_path = public, extensions
as $$
declare
  nq    text := ' ' || trim(regexp_replace(public.norm(coalesce(p_q, '')), '[^a-z0-9]+', ' ', 'g')) || ' ';
  r     record;
  w     text;
  ws    text[];
  alts  text[];
  parts text[] := '{}';
begin
  -- 1) expressões (a mais longa primeiro), viram (frase | alternativas)
  for r in select phrase, sp.alts from public.search_phrases sp order by length(phrase) desc loop
    if position(' ' || r.phrase || ' ' in nq) > 0 then
      parts := parts || ('(' || (select string_agg(public.phrase_tsq(a), ' | ') from unnest(array[r.phrase] || r.alts) a) || ')');
      nq := replace(nq, ' ' || r.phrase || ' ', ' ');
    end if;
  end loop;

  -- 2) palavras soltas: sem as de intenção (se sobrar alguma coisa), com singular e sinônimos
  ws := array_remove(regexp_split_to_array(trim(nq), ' +'), '');
  if exists (select 1 from unnest(ws) x where not exists (select 1 from public.search_stopwords s where s.word = x))
     or cardinality(parts) > 0 then
    ws := array(select x from unnest(ws) with ordinality t(x, i)
                where not exists (select 1 from public.search_stopwords s where s.word = x) order by i);
  end if;

  foreach w in array ws loop
    alts := array[w] || public.singular_forms(w);
    alts := alts || coalesce((select array_agg(distinct y) from public.search_synonyms s, unnest(s.synonyms) y where s.term = any(alts)), '{}');
    parts := parts || ('(' || (
      select string_agg(case when length(a) >= 2 then quote_literal(a) || ':*' else quote_literal(a) end, ' | ')
      from (select distinct a from unnest(alts) a) d) || ')');
  end loop;
  if cardinality(parts) = 0 then
    return null;
  end if;
  return to_tsquery('simple', array_to_string(parts, ' & '));
end $$;
