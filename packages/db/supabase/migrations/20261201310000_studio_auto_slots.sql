-- Studio: até 3 posts automáticos por dia, cada um com horário, formato e "aprovar e publicar sozinho" próprios.
-- auto_slot: qual horário do dia criou o post (0, 1, 2); auto_publish: este post pode ser aprovado e publicado sozinho.
alter table public.studio_posts add column if not exists auto_slot smallint;
alter table public.studio_posts add column if not exists auto_publish boolean not null default false;
