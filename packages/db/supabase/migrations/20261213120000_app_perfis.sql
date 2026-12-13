-- Contas do app (login por código no e-mail, Supabase Auth). Ver docs/app.md.
--
-- auth.users é do Supabase Auth; aqui fica só o que é nosso (nome do perfil e, depois, os pontos).
-- RLS ligado e SEM políticas, como em price_alerts: anon e authenticated não leem nem gravam;
-- só a chave de serviço (no Worker do site, rotas /api/app/*) acessa.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text check (name is null or char_length(name) <= 40),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;

comment on table public.profiles is 'Perfil das contas do app (1 por auth.users). Só a chave de serviço acessa (RLS sem políticas).';

-- Cria o perfil junto com a conta (primeiro código confirmado no e-mail).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
