-- Slugs criados de títulos com entidade HTML ("P&#xe9;tala" → "p-xe9-tala"): refaz pelo título já corrigido,
-- mantendo o sufixo de 6 caracteres; o endereço antigo vira 301 (product_redirects).
set statement_timeout = 0;

create temp table _slug_fix on commit drop as
select p.id, p.slug as old_slug, public.slugify(p.title) || '-' || right(p.slug, 6) as new_slug
from public.products p
where p.slug ~ '-x[c-f][0-9a-f]-';

delete from _slug_fix f where f.new_slug = f.old_slug
  or exists (select 1 from public.products p where p.slug = f.new_slug)
  or f.new_slug in (select new_slug from _slug_fix group by new_slug having count(*) > 1);

insert into public.product_redirects (slug, product_id)
select old_slug, id from _slug_fix
on conflict (slug) do update set product_id = excluded.product_id;

update public.products p set slug = f.new_slug
from _slug_fix f where p.id = f.id;
