-- Moda mais dividida (pedido do dono: 30 mil itens em poucas subcategorias)
--  "Blusas, camisas e camisetas" → "Blusas e camisetas" + "Camisas e polos"
--  "Calças, shorts e saias"      → "Shorts, bermudas e saias" + "Calças e jeans"
insert into public.categories (parent_id, slug, path, name, sort_order, priority, keywords, neg_keywords, require_parent)
select r.id, v.slug, 'moda/' || v.slug, v.name, v.so, 60, v.kw, v.neg, false
from public.categories r,
(values
  ('camisas-polos', 'Camisas e polos', 1003,
     array['camisas?', 'camisa social', 'camisa polo', 'polos?', 'camisa (de )?linho', 'camisa xadrez', 'camisa jeans', 'camisa manga (longa|curta)'],
     array['barbie', 'brinquedo', 'camisa de forca', 'camisas? (de )?(time|futebol|selecao|clube|torcedor|jogo)', 'camisinha']),
  ('calcas-jeans', 'Calças e jeans', 1004,
     array['calcas?', 'calca jeans', 'jeans', 'jogger', 'pantalona', 'pantacourt', 'culote', 'wide leg', 'skinny', 'cargo'],
     array['barbie', 'brinquedo', 'meia[- ]calca', 'calca (de )?chuva', 'calca (motociclista|x11|texx|alpinestars|cordura)', 'short', 'shorts', 'bermuda', 'saia', 'jaqueta', 'camisa', 'vestido'])
) as v(slug, name, so, kw, neg)
where r.path = 'moda'
on conflict do nothing;

update public.categories
set name = 'Blusas e camisetas',
    keywords = array_remove(array_remove(array_remove(keywords, 'camisas?'), 'polos?'), 'camisetes?')
where path = 'moda/blusas-camisetas';

update public.categories
set name = 'Shorts, bermudas e saias',
    keywords = array_remove(array_remove(array_remove(array_remove(array_remove(array_remove(keywords, 'calcas?'), 'jeans'), 'jogger'), 'pantalona'), 'pantacourt'), 'culote'),
    sort_order = 1005
where path = 'moda/calcas-shorts-saias';

-- Move os produtos pelo começo do nome (barato: sem reclassificar o catálogo)
update public.products p set category_id = (select id from public.categories where path = 'moda/camisas-polos'), updated_at = now()
where p.category_id = (select id from public.categories where path = 'moda/blusas-camisetas')
  and public.norm(p.title) ~ '^(kit \d+ )?(camisas?|polos?|camisa polo)\M'
  and public.norm(p.title) !~ '\m(time|futebol|selecao|clube|torcedor)\M';

update public.products p set category_id = (select id from public.categories where path = 'moda/calcas-jeans'), updated_at = now()
where p.category_id = (select id from public.categories where path = 'moda/calcas-shorts-saias')
  and public.norm(p.title) ~ '^(kit \d+ )?(calcas?|jeans|jogger|pantalona|pantacourt|culote)\M';
