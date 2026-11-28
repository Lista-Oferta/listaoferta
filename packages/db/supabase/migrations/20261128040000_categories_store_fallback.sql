-- =========================================================
-- Categorias: Livros, Bebidas e Alimentos, mais palavras-chave e
-- classificação de reserva pela loja (segmento informado pela rede, depois nome da loja).
-- Ordem: título do produto → segmento da loja → nome da loja.
-- =========================================================

alter table public.stores add column if not exists segment text;

insert into public.categories (slug, name, path, sort_order, priority, image_url, description, keywords) values
  ('livros', 'Livros', 'livros', 17, 15, '/images/cat/livros.webp',
   'Livros, box e lançamentos com os menores preços.',
   '{livro,livros,box de livros,livraria,editora,romance,biografia,hq,manga,box}'),
  ('bebidas-alimentos', 'Bebidas e Alimentos', 'bebidas-alimentos', 18, 92, '/images/cat/bebidas-alimentos.webp',
   'Vinhos, cervejas, cafés e alimentos.',
   '{vinho,vinhos,vinicola,espumante,champagne,cerveja,whisky,gin,vodka,licor,cachaca,cafe em graos,cafe moido,capsula de cafe,chocolate,panetone,biscoito,alimentos,bebidas,bar}')
on conflict (slug) do update set
  name = excluded.name, sort_order = excluded.sort_order, priority = excluded.priority,
  image_url = excluded.image_url, description = excluded.description, keywords = excluded.keywords;

-- Palavras extras (inclui termos que aparecem nos segmentos das lojas)
update public.categories set keywords = keywords || '{almofada,moveis,decoracao,vasos decorativos,cozinhas,lixeira,potes,faqueiro,colchoes}'::text[] where slug = 'casa-decoracao';
update public.categories set keywords = keywords || '{palmilha,calcados,calcado}'::text[]                                            where slug = 'calcados';
update public.categories set keywords = keywords || '{crossfit,fitness,desempenho fisico}'::text[]                                     where slug = 'esporte-fitness';
update public.categories set keywords = keywords || '{perfumaria,farmacia,drogaria,manipulacao,skin care,cosmeticos,saude,bem-estar}'::text[] where slug = 'beleza';
update public.categories set keywords = keywords || '{fashion,moda,roupas,roupa,moda praia,moda fitness,malas,mochilas,acessorios}'::text[] where slug = 'moda';
update public.categories set keywords = keywords || '{eletrodomesticos,eletrodom}'::text[]                                              where slug = 'eletrodomesticos';
update public.categories set keywords = keywords || '{eletronicos}'::text[]                                                            where slug = 'tv-audio';
update public.categories set keywords = keywords || '{construcao,construcao civil,bombas de agua,pressurizador}'::text[]                 where slug = 'ferramentas';
update public.categories set keywords = keywords || '{brinquedos,colecionaveis,funko}'::text[]                                          where slug = 'bebes-brinquedos';
update public.categories set keywords = keywords || '{hardware,pc gamer}'::text[]                                                       where slug = 'informatica';
update public.categories set keywords = keywords || '{moto}'::text[]                                                                    where slug = 'automotivo';

-- Classificação com reserva pela loja
create or replace function public.category_for_product(p_title text, p_store_id bigint) returns bigint
language sql stable
set search_path = public, extensions
as $$
  select coalesce(
    public.category_for_title(p_title),
    (select public.category_for_title(s.segment) from public.stores s where s.id = p_store_id),
    (select public.category_for_title(s.name)    from public.stores s where s.id = p_store_id)
  )
$$;

-- match_offers: produto novo já nasce classificado (título → loja)
create or replace function public.match_offers(p_offer_ids uuid[]) returns uuid[]
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  r   record;
  pid uuid;
  result uuid[];
begin
  for r in
    select o.id, o.title, o.gtin, o.image_url, o.store_id
    from public.offers o
    where o.id = any(p_offer_ids) and o.product_id is null
  loop
    pid := null;
    if r.gtin is not null then
      select p.id into pid from public.products p where p.gtin = r.gtin;
    end if;

    if pid is null then
      insert into public.products (slug, title, gtin, image_url, category_id)
      values (public.slugify(r.title) || '-' || substr(md5(r.id::text), 1, 6), r.title, r.gtin, r.image_url,
              public.category_for_product(r.title, r.store_id))
      on conflict (gtin) do update set gtin = excluded.gtin
      returning id into pid;
    end if;

    update public.offers set product_id = pid where id = r.id;
  end loop;

  select coalesce(array_agg(distinct o.product_id), '{}') into result
  from public.offers o
  where o.id = any(p_offer_ids) and o.product_id is not null;

  return result;
end $$;

-- Reclassificação em lote com a mesma regra (usa a loja de qualquer oferta do produto)
create or replace function public.classify_products(p_all boolean default false) returns int
language plpgsql security definer
set search_path = public, extensions
as $$
declare n int;
begin
  with target as (
    select p.id,
           public.category_for_product(p.title, (select o.store_id from public.offers o where o.product_id = p.id limit 1)) as cat
    from public.products p
    where not p.category_locked and (p_all or p.category_id is null)
  )
  update public.products p set category_id = t.cat
  from target t
  where p.id = t.id and t.cat is not null and p.category_id is distinct from t.cat;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.match_offers(uuid[])        from public, anon, authenticated;
revoke execute on function public.classify_products(boolean)  from public, anon, authenticated;
grant  execute on function public.match_offers(uuid[])        to service_role;
grant  execute on function public.classify_products(boolean)  to service_role;
