-- SEO: produto retirado do catálogo redireciona (301) para o produto VIVO mais parecido, e não para a categoria
-- (o Google trata 301 para categoria como "soft 404" e a página perde a posição). Sem parecido, continua a categoria.
-- O parecido é calculado em lotes pelo pg_cron (nada pesa na hora da visita): product_gone.target_slug.

alter table public.product_gone add column if not exists target_slug text;
alter table public.product_gone add column if not exists matched_at timestamptz;
create index if not exists product_gone_unmatched_idx on public.product_gone (gone_at desc) where matched_at is null;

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
        and (root_id is null or p.root_category_id = root_id)
      order by ts_rank(p.search_vector, tsq) desc, p.offer_count desc
      limit 1;
      k := k - 1;
    end loop;
    update public.product_gone set target_slug = hit, matched_at = now() where slug = r.slug;
    n := n + 1;
  end loop;
  return n;
end
$$;

revoke all on function public.product_gone_match(int) from public, anon, authenticated;

-- lotes de 400 a cada 5 min (~71 mil em ~15 h), leve para a máquina Micro
select cron.schedule('produto-removido-parecido', '*/5 * * * *', $c$set statement_timeout = '120s'; select public.product_gone_match(400)$c$);

-- o parecido que sair do ar volta para a fila (recalcula)
select cron.schedule('produto-removido-recheck', '17 */6 * * *', $c$set statement_timeout = '120s';
  update public.product_gone g set matched_at = null, target_slug = null
  where g.target_slug is not null and not exists (select 1 from public.products p where p.slug = g.target_slug and p.offer_count > 0)$c$);
