-- Foto "sem imagem" da Awin (images*.productserve.com/noimage.gif, ex.: Fast Shop) conta como SEM foto:
-- assim o produto sai das vitrines, do topo e do blog (todos exigem foto). A importação já não grava mais
-- essa foto (packages/affiliates/src/awin.ts usa a da loja) e scripts/fix-images.ts busca a real na loja.
update public.products set image_url = null where image_url like '%noimage%';
update public.offers set image_url = null where image_url like '%noimage%';
