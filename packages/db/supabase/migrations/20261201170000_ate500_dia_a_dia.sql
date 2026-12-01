-- "Até R$ 500": mais tênis e itens do dia a dia que as pessoas gostam (garrafa térmica, mochila,
-- chinelo, fone, carregador, escova elétrica...), sem perder livros, Funko, air fryer e o perfume do Cebolinha.
update public.home_sections set
  subtitle = 'Tênis, fones, air fryer, perfumes, livros, Funko e mais do dia a dia',
  categories = '{tenis,sandalias-chinelos,acessorios-moda,fones,audio,smartwatches,cozinha-eletro,cozinha-utilidades,perfumes,cuidados-pessoais,hqs-mangas,literatura,colecionaveis,brinquedos,acessorios-celular,jogos-games}',
  boost = '{air ?fryer,fritadeira,tenis,nike,adidas,olympikus,puma,mizuno,asics,fila,vans,converse,all star,havaianas,crocs,stanley,garrafa termica,copo termico,mochila,fone,jbl,headset,smartwatch,power ?bank,carregador portatil,escova eletrica,secador,chapinha,perfume,funko,lego,kindle,box}',
  per_category = 2, max_items = 16
where key = 'ate-500';
