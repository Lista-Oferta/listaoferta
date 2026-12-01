-- "Até R$ 500": "tenis" solto puxava "tênis de mesa" e livros; tênis entram pela categoria e pelas marcas.
update public.home_sections set
  boost = '{air ?fryer,fritadeira eletrica,nike,adidas,olympikus,puma,mizuno,asics,fila,vans,converse,all star,havaianas,crocs,stanley,garrafa termica,copo termico,mochila,fone,jbl,headset,smartwatch,power ?bank,carregador portatil,escova eletrica,secador de cabelo,chapinha,perfume,funko,lego,kindle,box}',
  exclude_terms = '{capa,capinha,pelicula,cabo,adaptador,refil,tenis de mesa,danfoss,hermetico,filtro secador,compressor}'
where key = 'ate-500';
