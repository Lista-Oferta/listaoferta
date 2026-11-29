-- =========================================================
-- P1 — Taxonomia própria (principal → subcategoria) e classificador por pontuação.
-- Espelho exato de packages/db/taxonomy/classify.mjs (testado contra o catálogo real).
-- Os dados (categorias, palavras, lojas indicadas) vêm da migração seguinte, gerada por
-- packages/db/taxonomy/build.mjs a partir de taxonomy.json.
-- =========================================================

-- ---------- Normalização ----------
-- Texto para classificar: minúsculas, sem acento, espaços simples
create or replace function public.norm_key(t text) returns text
language sql immutable parallel safe
set search_path = public, extensions
as $$ select btrim(regexp_replace(public.norm(t), '[[:space:]]+', ' ', 'g')) $$;

-- Decodifica entidades HTML que algumas lojas mandam no título ("Capad&#xF3;cia")
create or replace function public.html_decode(p text) returns text
language plpgsql immutable
as $$
declare
  t text := p;
  m text;
  i int := 0;
begin
  if t is null or position('&' in t) = 0 then
    return t;
  end if;
  loop
    m := substring(t from '&#[xX]([0-9a-fA-F]{1,6});');
    exit when m is null or i > 50;
    t := regexp_replace(t, '&#[xX]' || m || ';', chr(('x' || lpad(m, 8, '0'))::bit(32)::int), 'g');
    i := i + 1;
  end loop;
  loop
    m := substring(t from '&#([0-9]{1,7});');
    exit when m is null or i > 100;
    t := replace(t, '&#' || m || ';', chr(m::int));
    i := i + 1;
  end loop;
  return replace(replace(replace(replace(replace(replace(t,
    '&quot;', '"'), '&apos;', ''''), '&lt;', '<'), '&gt;', '>'), '&nbsp;', ' '), '&amp;', '&');
end $$;

-- ---------- Regras nas categorias ----------
alter table public.categories add column if not exists neg_keywords   text[] not null default '{}';
alter table public.categories add column if not exists req_keywords   text[] not null default '{}';
alter table public.categories add column if not exists store_keywords text[] not null default '{}';
alter table public.categories add column if not exists require_parent boolean not null default false;
alter table public.categories add column if not exists neg_regex   text;
alter table public.categories add column if not exists req_regex   text;
alter table public.categories add column if not exists store_regex text;

create or replace function public.kw_to_regex(k text[]) returns text
language sql immutable
as $$ select case when coalesce(cardinality(k), 0) = 0 then null else '\m(' || array_to_string(k, '|') || ')\M' end $$;

create or replace function public.categories_kw_regex() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.kw_regex    := public.kw_to_regex(new.keywords);
  new.neg_regex   := public.kw_to_regex(new.neg_keywords);
  new.req_regex   := public.kw_to_regex(new.req_keywords);
  new.store_regex := public.kw_to_regex(new.store_keywords);
  return new;
end $$;

drop trigger if exists categories_kw_regex on public.categories;
create trigger categories_kw_regex
  before insert or update of keywords, neg_keywords, req_keywords, store_keywords on public.categories
  for each row execute function public.categories_kw_regex();

-- ---------- Lojas indicadas para uma categoria ----------
create table if not exists public.store_category_hints (
  store_key   text primary key,               -- norm_key(nome da loja)
  category_id bigint not null references public.categories(id) on delete cascade,
  weight      int not null default 8,
  exclusive   boolean not null default false   -- produtos da loja só podem cair na principal dessa categoria
);
alter table public.store_category_hints enable row level security;

-- ---------- Categoria principal desnormalizada no produto ----------
alter table public.products add column if not exists root_category_id bigint references public.categories(id) on delete set null;

create or replace function public.products_root_category() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.root_category_id := (select coalesce(c.parent_id, c.id) from public.categories c where c.id = new.category_id);
  return new;
end $$;

drop trigger if exists products_root_category on public.products;
create trigger products_root_category
  before insert or update of category_id on public.products
  for each row execute function public.products_root_category();

create index if not exists products_root_offer_idx    on public.products (root_category_id, offer_count desc, id) where offer_count > 0;
create index if not exists products_root_price_idx    on public.products (root_category_id, min_price, id) where offer_count > 0;
create index if not exists products_root_discount_idx on public.products (root_category_id, discount_pct desc nulls last, id) where offer_count > 0;
create index if not exists products_root_updated_idx  on public.products (root_category_id, updated_at desc, id) where offer_count > 0;

-- Busca também encontra pelo nome da principal ("Celulares" acha smartphones)
create or replace function public.products_search_vector() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.search_vector :=
       setweight(to_tsvector('simple', public.norm(new.title)), 'A')
    || setweight(to_tsvector('simple', public.norm((select b.name from public.brands b where b.id = new.brand_id))), 'B')
    || setweight(to_tsvector('simple', public.norm(new.model)), 'B')
    || setweight(to_tsvector('simple', public.norm((
         select string_agg(c.name, ' ') from public.categories c
         where c.id = new.category_id
            or c.id = (select c2.parent_id from public.categories c2 where c2.id = new.category_id)))), 'C')
    || setweight(to_tsvector('simple', public.norm((select string_agg(v, ' ') from jsonb_each_text(new.attributes) as a(k, v)))), 'D');
  return new;
end $$;

-- ---------- Classificador ----------
-- Pontuação: título 7 (12 nas 3 primeiras palavras) · categoria da loja/feed 6 · loja indicada = weight
-- · ramo/nome da loja casa a principal 4 · subcategoria soma o sinal da principal · neg exclui
-- · req exige palavra extra (ou a loja indicar a subcategoria) · require_parent exige sinal da principal.
-- Mínimo 4. Empate: menor priority.
create or replace function public.classify_product(p_title text, p_hint text default null, p_store_id bigint default null)
returns bigint
language plpgsql stable
set search_path = public, extensions
as $$
declare
  t   text := public.norm_key(public.html_decode(p_title));
  h   text;
  ht  text := public.norm_key(p_hint);
  st  text := '';
  sk  text;
  hint_cat    bigint;
  hint_parent bigint;
  hint_w      int := 0;
  hint_excl   boolean := false;
  result      bigint;
begin
  if t = '' then
    return null;
  end if;
  h := coalesce(substring(t from '^[^ ]+( [^ ]+){0,2}'), t);

  if p_store_id is not null then
    select public.norm_key(coalesce(s.segment, '') || ' ' || s.name), public.norm_key(s.name)
      into st, sk
    from public.stores s where s.id = p_store_id;
    select x.category_id, coalesce(c.parent_id, c.id), x.weight, x.exclusive
      into hint_cat, hint_parent, hint_w, hint_excl
    from public.store_category_hints x
    join public.categories c on c.id = x.category_id
    where x.store_key = sk;
    hint_excl := coalesce(hint_excl, false);
    st := coalesce(st, '');
  end if;

  with par as (
    select p.id, p.priority,
      case
        when hint_excl and p.id is distinct from hint_parent then null
        when p.neg_regex is not null and not hint_excl and t ~ p.neg_regex then null
        else
            (case when p.store_regex is not null and st ~ p.store_regex then 4 else 0 end)
          + (case when hint_cat = p.id then hint_w when hint_parent = p.id then 4 else 0 end)
          + (case when p.kw_regex is not null and t ~ p.kw_regex then (case when h ~ p.kw_regex then 12 else 7 end) else 0 end)
          + (case when p.kw_regex is not null and ht <> '' and ht ~ p.kw_regex then 6 else 0 end)
      end as psig
    from public.categories p
    where p.parent_id is null
  ),
  kids as (
    select c.id, c.priority, par.psig,
        (case when c.kw_regex is not null and t ~ c.kw_regex
                   and (c.req_regex is null or t ~ c.req_regex or hint_cat = c.id)
              then (case when h ~ c.kw_regex then 12 else 7 end) else 0 end)
      + (case when c.kw_regex is not null and ht <> '' and ht ~ c.kw_regex then 6 else 0 end)
      + (case when hint_cat = c.id then hint_w else 0 end) as own
    from public.categories c
    join par on par.id = c.parent_id and par.psig is not null
    where not (c.require_parent and par.psig = 0)
      and not (c.neg_regex is not null and t ~ c.neg_regex)
  ),
  cand as (
    select id, priority, psig as score from par where psig is not null
    union all
    select id, priority, own + psig from kids where own > 0
  )
  select id into result
  from cand
  where score >= 4
  order by score desc, priority asc
  limit 1;

  return result;
end $$;

-- Compatibilidade com chamadas antigas
create or replace function public.category_for_title(p_title text) returns bigint
language sql stable
set search_path = public, extensions
as $$ select public.classify_product(p_title, null, null) $$;

create or replace function public.category_for_product(p_title text, p_store_id bigint) returns bigint
language sql stable
set search_path = public, extensions
as $$ select public.classify_product(p_title, null, p_store_id) $$;

-- Produto novo já nasce classificado (título + categoria da loja + loja)
create or replace function public.match_offers(p_offer_ids uuid[]) returns uuid[]
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  r   record;
  pid uuid;
  result uuid[];
begin
  for r in
    select o.id, o.title, o.gtin, o.image_url, o.store_id, o.category_hint
    from public.offers o
    where o.id = any(p_offer_ids) and o.product_id is null
  loop
    pid := null;
    if r.gtin is not null then
      select p.id into pid from public.products p where p.gtin = r.gtin;
    end if;

    if pid is null then
      insert into public.products (slug, title, gtin, image_url, category_id)
      values (public.slugify(r.title) || '-' || substr(md5(r.id::text), 1, 6), public.html_decode(r.title), r.gtin, r.image_url,
              public.classify_product(r.title, r.category_hint, r.store_id))
      on conflict (gtin) do update set gtin = excluded.gtin
      returning id into pid;
    end if;

    update public.offers set product_id = pid where id = r.id;
  end loop;

  select coalesce(array_agg(distinct o.product_id), '{}') into result
  from public.offers o
  where o.id = any(p_offer_ids) and o.product_id is not null;

  return result;
end $$;

-- Reclassificação em lotes (p_all = refaz todos os não travados)
create or replace function public.classify_products_batch(p_after uuid default null, p_limit int default 1000, p_all boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '120s'
as $$
declare
  v_last uuid;
  v_updated int;
begin
  with batch as (
    select p.id, p.title
    from public.products p
    where (p_after is null or p.id > p_after)
      and not p.category_locked
      and (p_all or p.category_id is null)
    order by p.id
    limit p_limit
  ),
  target as (
    select b.id,
           public.classify_product(
             b.title,
             (select string_agg(distinct o.category_hint, ' | ') from public.offers o
               where o.product_id = b.id and o.category_hint is not null),
             (select o.store_id from public.offers o where o.product_id = b.id order by o.store_id limit 1)
           ) as cat
    from batch b
  ),
  upd as (
    update public.products p set category_id = t.cat
    from target t
    where p.id = t.id and p.category_id is distinct from t.cat
    returning p.id
  )
  select (select max(id::text)::uuid from batch), (select count(*) from upd) into v_last, v_updated;

  return jsonb_build_object('last_id', v_last, 'updated', v_updated);
end $$;

revoke execute on function public.classify_products_batch(uuid, int, boolean) from public, anon, authenticated;
grant  execute on function public.classify_products_batch(uuid, int, boolean) to service_role;
revoke execute on function public.match_offers(uuid[]) from public, anon, authenticated;
grant  execute on function public.match_offers(uuid[]) to service_role;
grant  execute on function public.classify_product(text, text, bigint) to service_role;

-- ---------- Títulos com entidades HTML ----------
update public.offers   set title = public.html_decode(title) where title ~ '&(#[0-9]+|#[xX][0-9a-fA-F]+|amp|quot|apos|lt|gt|nbsp);';
update public.products set title = public.html_decode(title) where title ~ '&(#[0-9]+|#[xX][0-9a-fA-F]+|amp|quot|apos|lt|gt|nbsp);';
