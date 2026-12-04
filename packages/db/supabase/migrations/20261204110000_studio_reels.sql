-- Reels do Studio: vídeo MP4 gerado pelo automático (GitHub Actions) e publicado como Reels no Instagram e na Página.
alter table public.studio_posts add column if not exists video_url text;
