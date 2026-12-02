-- Blog automático (Studio → GitHub Actions → /api/feed/blog). Os posts manuais continuam em MDX no repositório;
-- o site mostra os dois juntos (apps/web/src/lib/blog.ts).
create table if not exists public.blog_posts (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  title            text not null check (char_length(title) between 20 and 110),        -- H1
  seo_title        text not null check (char_length(seo_title) between 30 and 60),     -- <title>
  description      text not null check (char_length(description) between 110 and 160), -- meta description
  keyword          text not null,                                                       -- palavra-chave principal (única)
  keywords         text[] not null default '{}',                                        -- secundárias
  category         text not null check (category in ('guias','comparativos','cupons','datas')),
  cover            text,
  cover_alt        text,
  cover_credit     text,
  cover_credit_url text,
  tags             text[] not null default '{}',
  related_category text,
  body             text not null,   -- Markdown + blocos ::ofertas{...} (ver apps/web/src/lib/blog-md.ts)
  faq              jsonb not null default '[]',
  word_count       int not null default 0,
  status           text not null default 'publicado' check (status in ('rascunho','publicado','descartado')),
  origin           text not null default 'auto',
  publish_at       timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- palavra-chave nunca se repete (sem diferença de maiúsculas/acentos tratada no script)
create unique index if not exists blog_posts_keyword_key on public.blog_posts (lower(keyword));
create index if not exists blog_posts_pub on public.blog_posts (status, publish_at desc);

alter table public.blog_posts enable row level security;
drop policy if exists blog_posts_public_read on public.blog_posts;
create policy blog_posts_public_read on public.blog_posts
  for select to anon, authenticated
  using (status = 'publicado' and publish_at <= now());

-- Fotos do blog (banco de imagens gratuito, convertidas para WebP pelo script)
insert into storage.buckets (id, name, public)
values ('blog', 'blog', true)
on conflict (id) do nothing;
