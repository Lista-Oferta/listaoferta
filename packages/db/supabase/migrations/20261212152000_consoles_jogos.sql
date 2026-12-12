set statement_timeout = '120s';
-- Jogos sem a palavra "Jogo" no título (GTA VI, "Star Fox para Nintendo Switch 2") saem de Consoles e vão para Jogos
update public.categories set neg_keywords = neg_keywords || array['grand theft auto','gta','para nintendo','para playstation','para xbox','ultimate edition']
where slug = 'consoles' and not ('grand theft auto' = any(neg_keywords));
update public.categories set keywords = keywords || array['grand theft auto','gta [v0-9]+','para nintendo switch( 2)?$']
where slug = 'jogos-games' and not ('grand theft auto' = any(keywords));
update public.products p set category_id = j.id, root_category_id = 3, updated_at = now()
from public.categories j, public.categories c
where j.slug = 'jogos-games' and c.slug = 'consoles' and p.category_id = c.id
  and public.norm(p.title) ~ '\m(grand theft auto|gta|para nintendo|para playstation|para xbox)\M';
