-- Studio: blog automático (dias da semana, hora, assuntos em fila ou automáticos). Ver apps/studio/scripts/blog-generate.ts
alter table public.studio_brands
  add column if not exists blog jsonb not null default '{"enabled":false,"days":[1,3,5],"hour":9,"topics":[],"autoTopics":true,"publish":true}';
