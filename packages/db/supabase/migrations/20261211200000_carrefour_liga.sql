-- Filtro de eletro já no GitHub: Carrefour volta a importar (só celulares, informática, TV/áudio, games, eletro)
update public.stores set max_products = 3000 where slug = 'carrefour';
