-- Destaques Amazon: curadoria manual por links do Amazon Associados (sem API).
-- O Studio cadastra (POST /api/feed/amazon); o site mostra foto e nome, sem preço
-- (regra do Associados: preço só vindo da API oficial). Saída pelo /go/a/{asin}.
create table if not exists public.amazon_picks (
  asin text primary key check (asin ~ '^[A-Z0-9]{10}$'),
  url text not null,
  title text not null check (length(title) between 3 and 200),
  image text,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.amazon_picks enable row level security;

drop policy if exists amazon_picks_read on public.amazon_picks;
create policy amazon_picks_read on public.amazon_picks for select to anon, authenticated using (active);

grant select on public.amazon_picks to anon, authenticated;
