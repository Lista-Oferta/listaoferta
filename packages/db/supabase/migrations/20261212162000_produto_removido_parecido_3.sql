create or replace function public.product_gone_match(p_limit int default 400)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  w text[];
  k int;
  tsq tsquery;
  hit text;
  root_id bigint;
  n int := 0;
begin
  for r in
    select g.slug, g.category_path from public.product_gone g
    where g.matched_at is null
    order by g.gone_at desc
    limit p_limit
  loop
    -- palavras do slug (sem o código final), sem números soltos, sem palavras curtas e sem palavras de intenção
    w := array(
      select t.x
      from unnest(string_to_array(regexp_replace(r.slug, '-[0-9a-f]{6}$', ''), '-')) with ordinality as t(x, i)
      where length(t.x) >= 3 and t.x !~ '^[0-9]+$'
        and not exists (select 1 from public.search_stopwords s where s.word = t.x)
      order by t.i
      limit 5
    );
    hit := null;
    root_id := null;
    select c.id into root_id from public.categories c where c.path = split_part(coalesce(r.category_path, ''), '/', 1);
    k := least(coalesce(array_length(w, 1), 0), 4);
    -- começa exigindo as 4 primeiras palavras e afrouxa até 2 (a 1ª, que costuma ser o tipo/marca, sempre entra)
    while hit is null and k >= 2 loop
      tsq := to_tsquery('simple', array_to_string(w[1:k], ' & '));
      select p.slug into hit
      from public.products p
      where p.search_vector @@ tsq
        and p.offer_count > 0
        and p.slug <> r.slug
      order by (p.root_category_id is not distinct from root_id) desc, ts_rank(p.search_vector, tsq) desc, p.offer_count desc
      limit 1;
      k := k - 1;
    end loop;
    -- sem parecido com 2+ palavras: a 1ª palavra específica (pula "kit", "combo"...), ex.: "combo batom ..." -> batom
    if hit is null then
      for k in 1 .. coalesce(array_length(w, 1), 0) loop
        continue when w[k] in ('kit','combo','conjunto','pack','caixa','par','pares','jogo','unidade','unidades','novo','nova','original','oficial','infantil','masculino','feminino','adulto','preto','branco','azul');
        tsq := to_tsquery('simple', w[k]);
        select p.slug into hit
        from public.products p
        where p.search_vector @@ tsq and p.offer_count > 0 and p.slug <> r.slug
          and public.norm(p.title) like w[k] || ' %'
        order by (p.root_category_id is not distinct from root_id) desc, p.offer_count desc, p.discount_pct desc nulls last
        limit 1;
        exit;
      end loop;
    end if;
    update public.product_gone set target_slug = hit, matched_at = now() where slug = r.slug;
    n := n + 1;
  end loop;
  return n;
end
$$;


update public.product_gone set matched_at = null, target_slug = null where matched_at is not null;
