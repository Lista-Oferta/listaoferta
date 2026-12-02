-- =========================================================
-- Studio (criador de posts com IA) — esquema próprio, independente do ListaOferta.
-- Para separar em outro projeto: rode este arquivo num Supabase novo.
-- Aqui ele é aplicado pela migração packages/db/supabase/migrations/20261129250000_studio.sql (cópia).
-- Só a chave de serviço acessa (RLS ligado, sem políticas).
-- =========================================================

-- Marca / conta (pronto para multi-cliente no SaaS: cada post aponta para uma marca)
create table if not exists public.studio_brands (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  handle        text,                         -- @ do Instagram
  logo_url      text,
  primary_color text not null default '#03183a',
  accent_color  text not null default '#f7a401',
  style         text not null default 'tecnologico',  -- tecnologico | moderno | classico | minimalista
  source        jsonb not null default '{"type":"listaoferta","baseUrl":"https://www.listaoferta.com.br"}',
  -- automático: { enabled, perDay, publish (postar sozinho), minDiscount, minPrice, formats[], hour }
  auto          jsonb not null default '{"enabled":false,"perDay":2,"publish":false,"minDiscount":25,"minPrice":30,"formats":["feed"],"hour":11}',
  ai            jsonb not null default '{"copy":"auto","background":"modelo"}',  -- background: modelo | ia
  created_at    timestamptz not null default now()
);

create table if not exists public.studio_posts (
  id           uuid primary key default gen_random_uuid(),
  brand_id     uuid not null references public.studio_brands(id) on delete cascade,
  origin       text not null default 'manual',      -- manual | auto
  product_ref  text not null,                       -- slug/id na fonte
  product      jsonb not null,                      -- foto do produto no momento do post
  format       text not null default 'feed',        -- feed | story | carrossel
  style        text not null,
  colors       jsonb not null,                      -- { primary, accent }
  copy         jsonb not null,                      -- textos da arte + legenda (editáveis)
  background   text,                                -- URL de fundo gerado por IA (opcional)
  status       text not null default 'rascunho',    -- rascunho | aguardando | aprovado | publicado | descartado | erro
  images       text[] not null default '{}',        -- PNGs renderizados (Storage)
  error        text,
  scheduled_at timestamptz,
  published_at timestamptz,
  external_id  text,                                -- id do post no Instagram
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists studio_posts_brand_idx on public.studio_posts (brand_id, created_at desc);
create index if not exists studio_posts_status_idx on public.studio_posts (status, scheduled_at);
create index if not exists studio_posts_ref_idx on public.studio_posts (brand_id, product_ref);

alter table public.studio_brands enable row level security;
alter table public.studio_posts  enable row level security;

create or replace function public.studio_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists studio_posts_touch on public.studio_posts;
create trigger studio_posts_touch before update on public.studio_posts for each row execute function public.studio_touch();

-- Imagens dos posts (público: o Instagram precisa baixar pela URL)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('studio', 'studio', true, 8388608, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Marca inicial
insert into public.studio_brands (name, handle, logo_url)
select 'ListaOferta', '@listaoferta', 'https://www.listaoferta.com.br/brand/logo-1200.png'
where not exists (select 1 from public.studio_brands);

-- Logo para fundos escuros
alter table public.studio_brands add column if not exists logo_dark_url text;
update public.studio_brands set logo_dark_url = 'https://www.listaoferta.com.br/brand/logo-dark.png' where name = 'ListaOferta' and logo_dark_url is null;

-- Publicação (Instagram + Página do Facebook)
alter table public.studio_brands add column if not exists social jsonb not null default '{}';
alter table public.studio_posts add column if not exists targets text[] not null default '{}';
alter table public.studio_posts add column if not exists publish_results jsonb not null default '{}';

-- Automático: horários do dia (até 3)
alter table public.studio_posts add column if not exists auto_slot smallint;
alter table public.studio_posts add column if not exists auto_publish boolean not null default false;

-- Blog automático: { enabled, days[0=dom..6], hour (BRT), topics[], autoTopics, publish, lastRun }
alter table public.studio_brands
  add column if not exists blog jsonb not null default '{"enabled":false,"days":[1,3,5],"hour":9,"topics":[],"autoTopics":true,"publish":true}';
