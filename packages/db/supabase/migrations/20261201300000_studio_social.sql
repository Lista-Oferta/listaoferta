-- Studio: publicação no Instagram e na Página do Facebook (Graph API).
-- social: contas descobertas pelo token { page_id, page_name, ig_user_id, ig_username, checked_at }
alter table public.studio_brands add column if not exists social jsonb not null default '{}';
-- targets: onde publicar (instagram, facebook); publish_results: { instagram: {id,url,error,at}, facebook: {...} }
-- status ganha: agendado | publicando
alter table public.studio_posts add column if not exists targets text[] not null default '{}';
alter table public.studio_posts add column if not exists publish_results jsonb not null default '{}';
