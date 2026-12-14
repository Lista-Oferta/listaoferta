-- =========================================================
-- SEO dos produtos (14/12/2026): só uma seleção vai para o Google e para as IAs.
--
-- Antes: ~112 mil páginas de produto no sitemap, 96% com 1 loja só e texto padrão ("conteúdo fino").
-- Agora: cada loja foco (stores.seo_quota, padrão 500) indexa os seus produtos mais desejados,
-- e todo produto vendido em 2+ lojas (comparação de verdade) também. Total esperado: ~12–15 mil.
--   - products.seo_index = true  → sitemap, indexável, liberado para robôs de IA (lista em home_cache 'seo:slugs')
--   - products.seo_index = false → página continua no ar para as pessoas, mas com noindex, follow e fora do sitemap
-- Atualização diária (pg_cron 'refresh-seo-produtos'): refresh_seo_products() recalcula a nota e troca só o que mudou.
-- Documentação: docs/seo-produtos.md
-- =========================================================

alter table public.stores   add column if not exists seo_quota int not null default 0;
alter table public.products add column if not exists seo_index boolean not null default false;
create index if not exists products_seo_index_idx on public.products (id) where seo_index;

-- Seleção atual com a nota e o motivo (para conferir e depurar; o site lê só products.seo_index)
create table if not exists public.seo_products (
  product_id uuid primary key references public.products(id) on delete cascade,
  store_id   bigint,            -- loja foco pela qual entrou (null = entrou por estar em 2+ lojas)
  score      real not null,
  reason     text not null,     -- 'loja' (top N da loja foco) | 'multi' (2+ lojas)
  picked_at  timestamptz not null default now()
);
alter table public.seo_products enable row level security;  -- sem leitura pública

-- Lojas foco com produtos (packages/db/taxonomy/lojas-foco.json): 500 cada
update public.stores set seo_quota = 500
where slug in ('samsung','oppo','kabum','adidas','centauro','fastshop','motorola','consul','friopecas','dafiti','c-a',
               'natura','oboticario','eudora','perfumaria-sumire','livrarias-curitiba','funko','giuliana-flores','lego',
               'olympikus','jbl','asics','beleza-na-web','cobasi','lenovo-rakuten','mobly-awin');

create or replace function public.refresh_seo_products() returns jsonb
language plpgsql
set search_path = public, extensions
as $$
declare
  n_total int; n_on int; n_off int; slugs jsonb;
begin
  -- Desejo = cliques reais (90 dias) + vendido em várias lojas + escolhido pela curadoria com IA
  --          + categoria de desejo + faixa de preço + marca; acessório/peça perde; quem já está ganha um pouco (estabilidade).
  create temp table _clk on commit drop as
    select product_id, count(*)::real as c
    from public.clicks
    where created_at > now() - interval '90 days' and product_id is not null
    group by 1;

  create temp table _cand on commit drop as
  select distinct on (o.store_id, p.id)
    o.store_id, p.id as product_id,
    ( 12 * ln(1 + coalesce(k.c, 0))
    + 10 * least(greatest(p.offer_count - 1, 0), 3)
    + case when exists (select 1 from public.home_ai_picks a where a.product_id = p.id) then 15 else 0 end
    + case when p.has_coupon then 4 else 0 end
    + least(coalesce(p.discount_pct, 0), 50) / 5
    + case p.root_category_id
        when 2 then 8 when 4 then 8 when 3 then 8 when 5 then 8          -- celulares, informática, games, TV/áudio
        when 7 then 6 when 6 then 6 when 10 then 6 when 8 then 6         -- eletro, eletroportáteis, beleza, calçados
        when 9 then 4 when 17 then 4 when 252 then 3 when 12 then 3      -- moda, livros, flores, esporte
        else 0 end
    + case when p.min_price between 80 and 15000 then 5 when p.min_price < 40 then -5 else 0 end
    + case when p.brand_id is not null or p.attrs ? 'marca' then 3 else 0 end
    - case when public.norm(p.title) ~ '^(capas?|capinhas?|case|cases|peliculas?|tampas?|cabos?|carregador(es)?|adaptador(es)?|suportes?|refil|refis|reservatorio|filtros?|grip|skins?|adesivos?|protetor(es)? de tela|estojos?|pulseiras?|baterias?|fontes?|mangueiras?|pecas?|alcas?|correias?)\M' then 25 else 0 end
    - case when public.norm(p.title) ~ '\m(refil|reposicao|parafusos?|pecas? de)\M' then 10 else 0 end
    + case when p.seo_index then 6 else 0 end
    )::real as score
  from public.offers o
  join public.stores s   on s.id = o.store_id and s.seo_quota > 0 and s.is_active
  join public.products p on p.id = o.product_id and p.offer_count > 0 and p.image_url is not null
  left join _clk k on k.product_id = p.id
  where o.in_stock and o.link_dead_at is null
  order by o.store_id, p.id;

  create temp table _new on commit drop as
  select distinct on (product_id) product_id, store_id, score, reason
  from (
    select r.product_id, r.store_id, r.score, 'loja'::text as reason
    from (select c.*, row_number() over (partition by c.store_id order by c.score desc, c.product_id) as rn from _cand c) r
    join public.stores s on s.id = r.store_id
    where r.rn <= s.seo_quota
    union all
    select p.id, null::bigint, 0::real, 'multi'
    from public.products p
    where p.offer_count >= 2 and p.image_url is not null
  ) u
  order by product_id, (reason = 'loja') desc, score desc;

  delete from public.seo_products sp where not exists (select 1 from _new n where n.product_id = sp.product_id);
  insert into public.seo_products (product_id, store_id, score, reason)
  select product_id, store_id, score, reason from _new
  on conflict (product_id) do update set store_id = excluded.store_id, score = excluded.score, reason = excluded.reason;

  -- Só as linhas que mudam (o gatilho products_touch atualiza updated_at = lastmod do sitemap)
  update public.products p set seo_index = false
  where p.seo_index and not exists (select 1 from _new n where n.product_id = p.id);
  get diagnostics n_off = row_count;
  update public.products p set seo_index = true
  from _new n where n.product_id = p.id and not p.seo_index;
  get diagnostics n_on = row_count;

  -- Lista de slugs para o middleware liberar robôs de IA só nesses produtos (sem consultar o banco a cada visita)
  select coalesce(jsonb_agg(p.slug order by p.slug), '[]'::jsonb), count(*) into slugs, n_total
  from public.products p where p.seo_index;
  insert into public.home_cache (key, data, updated_at) values ('seo:slugs', slugs, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();

  return jsonb_build_object('total', n_total, 'entraram', n_on, 'sairam', n_off);
end $$;
revoke execute on function public.refresh_seo_products() from public, anon, authenticated;
grant execute on function public.refresh_seo_products() to service_role;

-- Sitemap de produtos: só a seleção
create or replace function public.sitemap_products(p_page int default 1, p_size int default 20000)
returns jsonb
language sql stable
as $$
  select coalesce(jsonb_agg(jsonb_build_array(slug, to_char(updated_at, 'YYYY-MM-DD')) order by id), '[]'::jsonb)
  from (
    select id, slug, updated_at
    from public.products
    where seo_index and offer_count > 0
    order by id
    offset (greatest(p_page, 1) - 1) * least(p_size, 20000)
    limit least(p_size, 20000)
  ) s
$$;

create or replace function public.sitemap_product_count() returns bigint
language sql stable
as $$ select count(*) from public.products where seo_index and offer_count > 0 $$;

-- Diário às 05:35 UTC (02:35 de Brasília), longe da limpeza do catálogo (02:50, 08:50...)
select cron.schedule('refresh-seo-produtos', '35 5 * * *', $c$set statement_timeout = '300s'; select public.refresh_seo_products()$c$);

-- 1ª seleção agora (job de uma vez só)
select cron.schedule('seo-produtos-inicial', '* * * * *', $job$set statement_timeout = '300s'; select public.refresh_seo_products(); select cron.unschedule('seo-produtos-inicial');$job$);
