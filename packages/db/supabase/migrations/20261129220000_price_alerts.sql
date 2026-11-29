-- Alertas de preço: o visitante deixa o e-mail e o preço desejado; confirma pelo e-mail (dupla confirmação)
-- e recebe um aviso quando o menor preço do produto chegar ao valor. Só a chave de serviço acessa.
create table if not exists public.price_alerts (
  id               uuid primary key default gen_random_uuid(),
  email            text not null check (email ~* '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' and length(email) <= 254),
  product_id       uuid not null references public.products(id) on delete cascade,
  target_price     numeric(12,2) not null check (target_price > 0),
  token            uuid not null default gen_random_uuid(),   -- confirmar / cancelar
  confirmed        boolean not null default false,
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  confirmed_at     timestamptz,
  last_notified_at timestamptz,
  unique (email, product_id)
);
create index if not exists price_alerts_product_idx on public.price_alerts (product_id) where active and confirmed;
create unique index if not exists price_alerts_token_idx on public.price_alerts (token);
alter table public.price_alerts enable row level security;  -- sem políticas: só a chave de serviço

-- Alertas a disparar: confirmados, ativos, preço atingido, sem aviso nos últimos 7 dias
create or replace function public.due_price_alerts(p_limit int default 200)
returns table (id uuid, email text, token uuid, target_price numeric, product_slug text, product_title text, min_price numeric, image_url text)
language sql stable security definer
set search_path = public, extensions
as $$
  select a.id, a.email, a.token, a.target_price, p.slug, p.title, p.min_price, p.image_url
  from public.price_alerts a
  join public.products p on p.id = a.product_id
  where a.active and a.confirmed
    and p.offer_count > 0 and p.min_price is not null and p.min_price <= a.target_price
    and (a.last_notified_at is null or a.last_notified_at < now() - interval '7 days')
  order by a.created_at
  limit greatest(1, least(coalesce(p_limit, 200), 1000))
$$;
revoke execute on function public.due_price_alerts(int) from public, anon, authenticated;
grant  execute on function public.due_price_alerts(int) to service_role;
