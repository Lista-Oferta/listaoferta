-- Studio: logo para fundos escuros (também em apps/studio/db/schema.sql)
alter table public.studio_brands add column if not exists logo_dark_url text;
update public.studio_brands set logo_dark_url = 'https://www.listaoferta.com.br/brand/logo-dark.png' where name = 'ListaOferta' and logo_dark_url is null;
