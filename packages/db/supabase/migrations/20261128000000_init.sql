-- =========================================================
-- Lista Oferta — schema inicial
-- Modelo: products (produto canônico) 1─N offers (uma por loja)
-- =========================================================

create extension if not exists unaccent;
create extension if not exists pg_trgm;

-- ---------- Catálogo base ----------

create table public.stores (
  id               bigint generated always as identity primary key,
  slug             text not null unique,
  name             text not null,
  logo_url         text,
  website_url      text,
  network          text not null,           -- 'lomadee' | 'awin' | 'amazon' | ...
  network_store_id text,                    -- id da loja dentro da rede
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (network, network_store_id)
);

create table public.categories (
  id          bigint generated always as identity primary key,
  parent_id   bigint references public.categories(id) on delete set null,
  slug        text not null unique,
  name        text not null,
  path        text not null,                -- ex: eletronicos/celulares
  sort_order  int not null default 0
);
create index on public.categories (parent_id);

create table public.brands (
  id    bigint generated always as identity primary key,
  slug  text not null unique,
  name  text not null
);

-- Produto canônico: agrupa a mesma mercadoria vendida em várias lojas
create table public.products (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  title        text not null,
  description  text,
  brand_id     bigint references public.brands(id) on delete set null,
  category_id  bigint references public.categories(id) on delete set null,
  gtin         text unique,                 -- EAN/GTIN: chave principal de matching
  model        text,
  image_url    text,
  attributes   jsonb not null default '{}', -- specs para facetas (cor, memória, voltagem...)
  -- desnormalizados (mantidos por trigger) para listagem e índice rápidos
  min_price    numeric(12,2),
  max_price    numeric(12,2),
  offer_count  int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on public.products (category_id);
create index on public.products (brand_id);
create index products_title_trgm on public.products using gin (title gin_trgm_ops);

-- Oferta: um item de uma loja vindo de um feed de afiliado
create table public.offers (
  id             uuid primary key default gen_random_uuid(),
  product_id     uuid references public.products(id) on delete set null, -- null = ainda não casado
  store_id       bigint not null references public.stores(id) on delete cascade,
  external_id    text not null,             -- id do item na loja/rede
  title          text not null,
  gtin           text,
  url            text not null,             -- url original
  affiliate_url  text not null,             -- deeplink com tracking
  image_url      text,
  price          numeric(12,2) not null,
  list_price     numeric(12,2),             -- preço "de"
  installments   jsonb,                     -- {"count":10,"value":199.90,"interest":false}
  shipping_price numeric(12,2),
  in_stock       boolean not null default true,
  raw            jsonb,                     -- payload original para debug/reprocessamento
  first_seen_at  timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  unique (store_id, external_id)
);
create index on public.offers (product_id) where in_stock;
create index on public.offers (gtin) where gtin is not null;
create index on public.offers (last_seen_at);

-- Histórico de preço (1 linha por mudança de preço)
create table public.price_history (
  offer_id     uuid not null references public.offers(id) on delete cascade,
  price        numeric(12,2) not null,
  captured_at  timestamptz not null default now(),
  primary key (offer_id, captured_at)
);

-- ---------- Cupons ----------

create type public.discount_type as enum ('percent', 'fixed', 'free_shipping', 'other');

create table public.coupons (
  id              uuid primary key default gen_random_uuid(),
  store_id        bigint not null references public.stores(id) on delete cascade,
  network         text not null,
  external_id     text,
  code            text,                     -- null = oferta sem código (só link)
  title           text not null,
  description     text,
  discount_type   public.discount_type not null default 'other',
  discount_value  numeric(12,2),
  min_purchase    numeric(12,2),
  affiliate_url   text not null,
  starts_at       timestamptz,
  expires_at      timestamptz,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (network, external_id)
);
create index on public.coupons (store_id) where is_active;
create index on public.coupons (expires_at);

-- ---------- Cliques (tracking de saída para afiliado) ----------

create table public.clicks (
  id          bigint generated always as identity primary key,
  offer_id    uuid references public.offers(id) on delete set null,
  coupon_id   uuid references public.coupons(id) on delete set null,
  product_id  uuid,
  store_id    bigint,
  source_path text,                         -- página de origem
  country     text,
  ua_hash     text,                         -- hash do user-agent (sem dado pessoal)
  created_at  timestamptz not null default now()
);
create index on public.clicks (created_at);
create index on public.clicks (store_id, created_at);

-- ---------- Triggers ----------

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();
create trigger coupons_touch before update on public.coupons
  for each row execute function public.touch_updated_at();

-- Grava histórico quando o preço muda
create or replace function public.record_price_change() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.price is distinct from old.price then
    insert into public.price_history (offer_id, price) values (new.id, new.price)
    on conflict do nothing;
  end if;
  return new;
end $$;

create trigger offers_price_history after insert or update of price on public.offers
  for each row execute function public.record_price_change();

-- Recalcula min/max/contagem do produto canônico
create or replace function public.refresh_product_stats(p_id uuid) returns void
language sql as $$
  update public.products p set
    min_price   = s.min_price,
    max_price   = s.max_price,
    offer_count = s.cnt
  from (
    select min(price) as min_price, max(price) as max_price, count(*)::int as cnt
    from public.offers
    where product_id = p_id and in_stock
  ) s
  where p.id = p_id;
$$;

create or replace function public.offers_refresh_product() returns trigger
language plpgsql as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.product_id is not null then
    perform public.refresh_product_stats(old.product_id);
  end if;
  if tg_op = 'INSERT' and new.product_id is not null then
    perform public.refresh_product_stats(new.product_id);
  elsif tg_op = 'UPDATE' and new.product_id is not null
        and new.product_id is distinct from old.product_id then
    perform public.refresh_product_stats(new.product_id);
  end if;
  return null;
end $$;

create trigger offers_product_stats after insert or update or delete on public.offers
  for each row execute function public.offers_refresh_product();

-- ---------- RLS ----------
-- Catálogo: leitura pública. Escrita só via service role (que ignora RLS).

alter table public.stores        enable row level security;
alter table public.categories    enable row level security;
alter table public.brands        enable row level security;
alter table public.products      enable row level security;
alter table public.offers        enable row level security;
alter table public.price_history enable row level security;
alter table public.coupons       enable row level security;
alter table public.clicks        enable row level security; -- sem policy: só service role

create policy "public read" on public.stores        for select using (is_active);
create policy "public read" on public.categories    for select using (true);
create policy "public read" on public.brands        for select using (true);
create policy "public read" on public.products      for select using (true);
create policy "public read" on public.offers        for select using (true);
create policy "public read" on public.price_history for select using (true);
create policy "public read" on public.coupons       for select using (is_active);
