-- Topo: o tênis adidas prioriza os ícones de estilo (Samba, Campus, Gazelle...) na faixa média de preço;
-- corrida só como reserva.
update public.home_hero set
  title_re = '^tenis\M.*\m(samba|gazelle|campus|superstar|forum|handball spezial|stan smith|sl 72)\M',
  fallback_re = '^tenis\M.*\m(ultraboost|adizero|supernova|runfalcon|duramo)\M',
  min_price = 299, max_price = 900
where position = 2;

select public.refresh_home_hero();
select public.refresh_home_curation();
