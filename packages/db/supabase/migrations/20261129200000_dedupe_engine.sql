-- =========================================================
-- P4 — Deduplicação: variações (tamanho, cor, voltagem) do mesmo item viram UM produto;
-- o mesmo item em lojas diferentes também, quando o título é específico (4+ palavras).
--   product_base_title(): título sem cor/voltagem (e, em moda/calçados, sem tamanho)
--   product_group_key():  principal | título base [| loja, se o título for curto/genérico]
--   attrs: atributos de variação viram lista (["38","39","40"]); attr_pairs() expande para facetas
--   product_redirects: slug antigo → produto que ficou (301)
-- Espelho do protótipo testado no catálogo (107 mil → 65 mil produtos).
-- =========================================================

alter table public.products add column if not exists group_key text;

create table if not exists public.product_redirects (
  slug       text primary key,
  product_id uuid not null references public.products(id) on delete cascade
);
alter table public.product_redirects enable row level security;
drop policy if exists "public read" on public.product_redirects;
create policy "public read" on public.product_redirects for select using (true);

create or replace function public.product_base_title(p_title text, p_root text) returns text
language plpgsql immutable
set search_path = public, extensions
as $$
declare
  t text := btrim(regexp_replace(regexp_replace(public.norm_key(p_title), '[^a-z0-9 ]', ' ', 'g'), ' +', ' ', 'g'));
  colors text := 'preto|preta|pretos|pretas|branco|branca|brancos|brancas|off ?white|offwhite|cru|creme|marfim|perola|gelo|cinza|chumbo|grafite|mescla|azul|marinho|navy|jeans|indigo|turquesa|petroleo|verde|militar|oliva|menta|musgo|esmeralda|vermelho|vermelha|rosa|pink|rose|salmao|fucsia|pessego|roxo|roxa|lilas|violeta|uva|lavanda|amarelo|amarela|mostarda|laranja|coral|terracota|ferrugem|tangerina|bege|nude|areia|kaki|caqui|camel|fendi|palha|marrom|cafe|chocolate|tabaco|conhaque|caramelo|castanho|whisky|vinho|bordo|marsala|dourado|dourada|ouro|prata|prateado|bronze|cobre|claro|clara|escuro|escura|sortido|sortida|colorido|colorida|multicolor|estampado|estampada|onix|black|white|grey|gray|blue|red';
  sizes text := 'pp|p|m|g|gg|xg|xgg|exg|exgg|eg|egg|g[1-5]|xs|s|l|xl|xxl|[2-5]xl|rn|u|unico|tamanho unico|plus size';
  i int;
begin
  if p_root in ('livros', 'bebidas-alimentos', 'saude') then
    return t;
  end if;
  t := regexp_replace(t, '(?<![a-z0-9])(?:(110|127|220|230) ?v(olts)?|bivolt)(?![a-z0-9])', ' ', 'g');
  t := regexp_replace(t, '(?<![a-z0-9])(?:' || colors || ')(?![a-z0-9])', ' ', 'g');
  if p_root in ('moda', 'calcados') then
    t := regexp_replace(t, '(?<![a-z0-9])(?:tam(anho)? [0-9a-z]{1,3}|n(umero)? [0-9]{2}|[0-9]{1,2} ?(anos|meses))(?![a-z0-9])', ' ', 'g');
    t := regexp_replace(t, '(?<![a-z0-9])(?:' || sizes || ')(?![a-z0-9])', ' ', 'g');
    for i in 1..3 loop
      t := btrim(regexp_replace(t, ' +(0?[0-9]|[1-4][0-9]|5[0-6])( [0-9]{1,2})? *$', ''));
    end loop;
  end if;
  return btrim(regexp_replace(t, ' +', ' ', 'g'));
end $$;

create or replace function public.product_group_key(p_title text, p_root text, p_store text) returns text
language sql immutable
set search_path = public, extensions
as $$
  with b as (select public.product_base_title(p_title, p_root) as base)
  select coalesce(p_root, '-') || '|' || b.base
         || case when array_length(regexp_split_to_array(b.base, ' '), 1) >= 4 then '' else '|' || coalesce(p_store, '') end
  from b
$$;

-- Atributos: (chave, valor) expandindo listas
create or replace function public.attr_pairs(j jsonb) returns table (key text, value text)
language sql immutable
as $$
  select e.key, coalesce(x.v, e.value #>> '{}')
  from jsonb_each(coalesce(j, '{}'::jsonb)) e
  left join lateral jsonb_array_elements_text(case when jsonb_typeof(e.value) = 'array' then e.value end) x(v) on true
$$;

-- União de atributos (valores diferentes viram lista ordenada)
create or replace function public.attrs_merge(a jsonb, b jsonb) returns jsonb
language sql immutable
as $$
  select coalesce(jsonb_object_agg(k, case when cardinality(v) = 1 then to_jsonb(v[1]) else to_jsonb(v) end), '{}'::jsonb)
  from (
    select k, array_agg(distinct x order by x) as v
    from (select key as k, value as x from public.attr_pairs(a)
          union
          select key, value from public.attr_pairs(b)) u
    where x is not null
    group by k
  ) z
$$;

-- Oferta nova: casa por GTIN; senão, pelo grupo (variação/mesmo item); senão, cria produto
create or replace function public.match_offers(p_offer_ids uuid[]) returns uuid[]
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  r      record;
  pid    uuid;
  cat    bigint;
  rslug  text;
  gk     text;
  result uuid[];
begin
  for r in
    select o.id, o.title, o.gtin, o.image_url, o.store_id, o.category_hint, s.name as store_name
    from public.offers o
    join public.stores s on s.id = o.store_id
    where o.id = any(p_offer_ids) and o.product_id is null
  loop
    pid := null;
    if r.gtin is not null then
      select p.id into pid from public.products p where p.gtin = r.gtin;
    end if;

    if pid is null then
      cat := public.classify_product(r.title, r.category_hint, r.store_id);
      select coalesce(pc.slug, c.slug) into rslug
      from public.categories c left join public.categories pc on pc.id = c.parent_id
      where c.id = cat;
      gk := public.product_group_key(r.title, rslug, r.store_name);
      select p.id into pid from public.products p where p.group_key = gk order by p.offer_count desc limit 1;

      if pid is null then
        insert into public.products (slug, title, gtin, image_url, category_id, group_key)
        values (public.slugify(r.title) || '-' || substr(md5(r.id::text), 1, 6), public.html_decode(r.title), r.gtin, r.image_url, cat, gk)
        on conflict (gtin) do update set gtin = excluded.gtin
        returning id into pid;
      else
        -- variação de um produto existente: soma os atributos (ex.: mais um tamanho)
        update public.products p
        set attrs = public.attrs_merge(p.attrs, public.extract_attrs(r.title, p.category_id)),
            image_url = coalesce(p.image_url, r.image_url)
        where p.id = pid;
      end if;
    end if;

    update public.offers set product_id = pid where id = r.id;
  end loop;

  select coalesce(array_agg(distinct o.product_id), '{}') into result
  from public.offers o
  where o.id = any(p_offer_ids) and o.product_id is not null;

  return result;
end $$;

revoke execute on function public.match_offers(uuid[]) from public, anon, authenticated;
grant  execute on function public.match_offers(uuid[]) to service_role;
