-- Marca e categoria informadas pela loja/rede (Awin traz nos feeds).
-- Usadas pela categorização própria (P1) e pela faceta de marca.
alter table public.offers add column if not exists brand text;
alter table public.offers add column if not exists category_hint text;
