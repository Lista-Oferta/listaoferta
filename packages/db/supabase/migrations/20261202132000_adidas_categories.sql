-- Vitrine adidas: a curadoria exige categorias (raízes onde a adidas tem produtos); sem infantil.
update public.home_sections set
  categories = '{moda,calcados,esporte-fitness}',
  exclude_terms = array['meia', 'meias', 'cadarco', 'palmilha', 'garrafa', 'squeeze', 'caneleira', 'infantil', 'bebe', 'kids', 'juvenil']
where key = 'adidas';

select public.refresh_home_curation();
