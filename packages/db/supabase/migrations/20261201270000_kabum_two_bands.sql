-- "Ofertas KaBuM!" = 8 itens até R$ 500 (vitrine oculta kabum-ate-500) + 8 acima de R$ 500 (tecnologia).
-- O site junta as duas e ordena do mais barato ao mais caro (lib/home.ts getSection).
update public.home_sections set min_price = 500 where key = 'tecnologia';

insert into public.home_sections (key, title, subtitle, position, active, in_chips, stores, categories, boost, exclude_terms, min_price, max_price, per_category, max_items)
values ('kabum-ate-500', 'KaBuM! até R$ 500', null, 95, true, false, '{Kabum}',
  '{fones,audio,smartwatches,perifericos,acessorios-gamer,jogos-games,cozinha-eletro,aspiradores,cuidados-pessoais,acessorios-celular,cameras-drones}',
  '{tws,bluetooth,sem fio,kit teclado,combo teclado,teclado e mouse,mouse gamer,teclado mecanico,headset,air ?fryer,robo aspirador,smartwatch,controle,dualsense,ps5,jbl,logitech,redragon,hyperx,razer,power ?bank,echo,alexa}',
  '{tampa,tampas,kit reposicao,reposicao,refil,capa,capinha,pelicula,suporte,cabo,adaptador,filtro,mesa,dj,interface de audio,mixer,controladora,mousepad,mouse pad,hub,pen drive,cartao de memoria,bateria,fonte,cooler,pasta termica,base de carregamento,com fio,gift card,cartao presente}',
  60, 500, 2, 12)
on conflict (key) do update set active = true, in_chips = false, stores = excluded.stores, categories = excluded.categories,
  boost = excluded.boost, exclude_terms = excluded.exclude_terms, min_price = excluded.min_price, max_price = excluded.max_price,
  per_category = excluded.per_category, max_items = excluded.max_items;
