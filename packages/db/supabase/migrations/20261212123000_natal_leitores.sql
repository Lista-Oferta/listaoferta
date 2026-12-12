-- Natal 2026 (12/12/2026): botão "Para leitores" (vitrine oculta natal-leitores): só best-sellers e séries queridas,
-- de preferência em box/edição de colecionador (presente), 2 por título na ordem abaixo; categoria livros, qualquer loja.
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'natal-leitores', 'Para leitores', null, 306, true, false, '{livros}', '{}', '{}', 30, 1500, 16, 1,
       array[
         '\mharry potter\M',
         '\m(jogos vorazes|amanhecer na colheita|cantiga dos passaros)\M',
         '\m(senhor dos aneis|o hobbit|silmarillion)\M',
         '\mhabitos atomicos\M',
         '\mquarta asa\M|\mchama de ferro\M',
         '\mpsicologia financeira\M',
         '\me assim que acaba\M|\mcomeca com a gente\M',
         '\mcafe com deus pai\M',
         '\mpercy jackson\M',
         '\mcorte de espinhos\M',
         '\mmais esperto que o diabo\M',
         '\mverity\M',
         '\mpai rico\M',
         '\mbiblioteca da meia.noite\M',
         '\m(cronicas de narnia|duna)\M',
         '\mtorto arado\M|\mtudo e rio\M',
         '\mpequeno principe\M',
         '\m1984\M'
       ],
       '{caderno,cadernos,brochurao,planner,agenda,album,albuns,figurinha,figurinhas,organizador,fichario,sketchbook,bloco,estojo,marcador,marca pagina,papelaria,adesivo,adesivos,colorir,apostila,concurso,funko,lego,camiseta,caneca,varinha,quebra-cabeca,quebra cabeca,jogo de tabuleiro,pelucia,poster,ebook,e-book,audiobook}'::text[]
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_price = excluded.max_price, max_items = excluded.max_items,
  per_category = excluded.per_category, hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms, position = excluded.position;
