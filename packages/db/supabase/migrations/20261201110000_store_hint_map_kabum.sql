-- =========================================================
-- Mapa "categoria da loja → nossa categoria" (reserva do classificador)
-- Usado só quando as palavras-chave não decidem. Prefixo da categoria da loja, normalizado
-- (ex.: "games > playstation"); o prefixo mais longo vence.
-- =========================================================
create table if not exists public.store_hint_map (
  store_key   text   not null,   -- norm_key(nome da loja)
  hint_prefix text   not null,   -- norm_key do começo da categoria da loja
  category_id bigint not null references public.categories(id) on delete cascade,
  primary key (store_key, hint_prefix)
);
alter table public.store_hint_map enable row level security;

insert into public.store_hint_map (store_key, hint_prefix, category_id)
select public.norm_key('Kabum'), public.norm_key(m.prefix), c.id
from (values
  ('Hardware', 'componentes'),
  ('Periféricos', 'perifericos'),
  ('Periféricos > Cabos e Adaptadores', 'perifericos'),
  ('Periféricos > Streamer', 'perifericos'),
  ('Energia', 'informatica'),
  ('Conectividade', 'redes'),
  ('Computadores', 'computadores'),
  ('Computadores > Monitores', 'monitores'),
  ('Tablets, iPads e E-readers', 'tablets'),
  ('Escritório', 'informatica'),
  ('Games', 'acessorios-gamer'),
  ('Games > Playstation', 'jogos-games'),
  ('Games > Nintendo', 'jogos-games'),
  ('Games > Xbox', 'jogos-games'),
  ('Games > Simuladores', 'acessorios-gamer'),
  ('Gift Card', 'games'),
  ('Áudio', 'audio'),
  ('Telefonia Fixa', 'informatica'),
  ('Ar e Ventilação', 'ar-ventilacao'),
  ('Eletroportáteis', 'eletroportateis'),
  ('Casa Inteligente', 'tv-audio')
) as m(prefix, slug)
join public.categories c on c.slug = m.slug
on conflict (store_key, hint_prefix) do update set category_id = excluded.category_id;

-- Classificador: igual ao anterior, com o mapa da loja como reserva no final
create or replace function public.classify_product(p_title text, p_hint text default null, p_store_id bigint default null)
returns bigint
language plpgsql
stable
set search_path to 'public', 'extensions'
as $function$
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

  -- Reserva: categoria da própria loja
  if result is null and sk is not null and ht <> '' then
    select m.category_id into result
    from public.store_hint_map m
    where m.store_key = sk and ht like m.hint_prefix || '%'
    order by length(m.hint_prefix) desc
    limit 1;
  end if;

  return result;
end $function$;

-- Reclassifica os produtos da KaBuM que ficaram sem categoria
update public.products p
set category_id = x.cat
from (
  select distinct on (o.product_id) o.product_id, public.classify_product(o.title, o.category_hint, o.store_id) as cat
  from public.offers o
  join public.stores s on s.id = o.store_id
  join public.products p2 on p2.id = o.product_id
  where s.slug = 'kabum' and p2.category_id is null and not coalesce(p2.category_locked, false)
) x
where p.id = x.product_id and x.cat is not null;

-- =========================================================
-- Vitrines da KaBuM: uma mista (home) e uma por categoria principal (abas e páginas de categoria)
-- =========================================================
update public.home_sections set per_category = 2, max_items = 16 where key = 'kabum';

insert into public.home_sections (key, title, subtitle, position, categories, boost, stores, in_chips, min_price, per_category, max_items)
values
  ('kabum-informatica', 'KaBuM!: Informática', null, 90, '{informatica}', '{notebook,rtx,ryzen,ssd,monitor,placa de video,processador,mouse,teclado}', '{Kabum}', false, 50, 3, 16),
  ('kabum-celulares',   'KaBuM!: Celulares',   null, 91, '{celulares}',   '{smartphone,iphone,galaxy,smartwatch}', '{Kabum}', false, 30, 4, 16),
  ('kabum-games',       'KaBuM!: Games',       null, 92, '{games}',       '{ps5,playstation,xbox,nintendo,switch,cadeira gamer,headset}', '{Kabum}', false, 50, 4, 16),
  ('kabum-tv-audio',    'KaBuM!: TV e Áudio',  null, 93, '{tv-audio}',    '{smart ?tv,soundbar,fone,headphone,caixa de som,camera}', '{Kabum}', false, 50, 4, 16)
on conflict (key) do update set
  title = excluded.title, categories = excluded.categories, boost = excluded.boost, stores = excluded.stores,
  in_chips = excluded.in_chips, min_price = excluded.min_price, per_category = excluded.per_category, max_items = excluded.max_items;
