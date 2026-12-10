-- Home focada em produtos desejados de marcas boas (conversão no link de afiliado):
--  1. vitrines por desejo, na ordem tecnologia → eletro → livros → perfumes → moda;
--  2. vitrines ocultas por marca (marca-{slug}) para a faixa "Compre pela marca" e as páginas de marca;
--  3. vitrine oculta "com-cupom" (produtos de lojas com cupom ativo) para /ofertas-com-cupom.

-- 1. Vitrines por desejo -----------------------------------------------------------------------------
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
values
  ('celulares-notebooks', 'Celulares e notebooks', 'Smartphones, notebooks, tablets e smartwatches de marca com o menor preço',
   4, true, true, '{smartphones,notebooks,tablets,smartwatches,computadores,monitores}', '{}', '{}', 300, null, 16, 4,
   '{}',
   '{capa,capinha,pelicula,suporte,cabo,adaptador,carregador,bateria,fonte,pulseira,case,estojo,teclado para,memoria,ssd,hd externo,peca,pecas,tela para,display para}'),
  ('eletro', 'Eletro e cozinha', 'Air fryer, cafeteira, robô aspirador, geladeira e lava e seca: os mais desejados da casa',
   5, true, true, '{cozinha-eletro,aspiradores,geladeiras,lavadoras,fogoes-fornos,ar-ventilacao,purificadores,cuidados-pessoais,passadoria}', '{}', '{}', 90, null, 16, 2,
   '{}',
   '{refil,peca,pecas,reposicao,tampa,tampas,filtro,resistencia,termostato,borracha,gaveta,prateleira,puxador,copo,jarra,para nutribullet,para liquidificador,para geladeira,para refrigerador,para freezer,acessorio,acessorios,mangueira,suporte,placa,motor,compressor,valvula,bomba}'),
  ('perfumes', 'Perfumes para presentear', 'Perfumes importados e nacionais de marca, kits e presentes',
   7, true, true, '{perfumes}', '{}', '{}', 60, 1500, 16, 16,
   '{}',
   '{amostra,miniatura,refil,decant,infantil,kids,teste,tester,desodorante,body splash,sabonete,hidratante,pet}'),
  ('gamer', 'Setup gamer', 'Headset, mouse, teclado, cadeira, monitor, console e jogos',
   9, true, true, '{perifericos,acessorios-gamer,cadeiras-gamer,monitores,consoles,jogos-games}', '{}', '{}', 100, null, 16, 3,
   '{}',
   '{capa,capinha,pelicula,suporte,cabo,adaptador,mousepad,mouse pad,hub,pen drive,cartao de memoria,bateria,fonte,cooler,pasta termica,gift card,cartao presente,case,estojo,peca,pecas,base de carregamento}'),
  ('tenis', 'Tênis de marca', 'Nike, adidas, New Balance, Puma, Asics, Mizuno, Olympikus e mais',
   10, true, true, '{tenis}', '{}', '{}', 150, null, 16, 2,
   array[
     '^tenis\M.*\mnike\M', '^tenis\M.*\madidas\M', '^tenis\M.*\mnew balance\M', '^tenis\M.*\mpuma\M',
     '^tenis\M.*\masics\M', '^tenis\M.*\mmizuno\M', '^tenis\M.*\mon running\M', '^tenis\M.*\mvans\M',
     '^tenis\M.*\mconverse\M', '^tenis\M.*\mfila\M', '^tenis\M.*\molympikus\M', '^tenis\M.*\mreebok\M'
   ],
   '{infantil,kids,juvenil,bebe,menino,menina,palmilha,cadarco,meia}')
on conflict (key) do update set
  title = excluded.title, subtitle = excluded.subtitle, position = excluded.position, active = excluded.active,
  in_chips = excluded.in_chips, categories = excluded.categories, stores = excluded.stores, boost_stores = excluded.boost_stores,
  min_price = excluded.min_price, max_price = excluded.max_price, max_items = excluded.max_items,
  per_category = excluded.per_category, hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms;

-- Ordem dos botões: Destaques, KaBuM!, adidas, Até R$ 500, tecnologia, eletro, livros, perfumes, moda, gamer, tênis, casa
update public.home_sections set position = 6  where key = 'livros';
update public.home_sections set position = 8  where key = 'moda';
update public.home_sections set position = 11, title = 'Casa e decoração',
  categories = '{cozinha-utilidades,decoracao,iluminacao}'  -- sem cama/mesa/banho e móveis (pedido do dono)
where key = 'casa';
update public.home_sections set title = 'Livros mais vendidos' where key = 'livros';

-- 2. Vitrines por marca (ocultas) --------------------------------------------------------------------
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'marca-' || st.slug, st.name, null, 200 + v.ord, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       array[st.name], '{}', 40, null, 12, 3, '{}',
       '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,tampa,meia,meias,cadarco,palmilha,amostra,miniatura,mousepad,mouse pad,gift card,cartao presente,sacola,embalagem}'
from (values ('kabum',1),('adidas',2),('centauro',3),('fastshop',4),('motorola',5),('dafiti',6),('natura',7),
             ('oboticario',8),('eudora',9),('perfumaria-sumire',10),('funko',11),('livrarias-curitiba',12)) v(slug, ord)
join public.stores st on st.slug = v.slug
on conflict (key) do update set
  title = excluded.title, active = true, in_chips = false, categories = excluded.categories, stores = excluded.stores,
  min_price = excluded.min_price, max_items = excluded.max_items, per_category = excluded.per_category, exclude_terms = excluded.exclude_terms;

-- 3. Produtos de lojas com cupom (oculta; a lista de lojas é atualizada por refresh_coupon_section) ----
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
values ('com-cupom', 'Ofertas com cupom', 'Produtos de lojas com cupom ativo: o preço comparado e ainda o desconto do código',
  300, true, false,
  '{smartphones,notebooks,tablets,smartwatches,monitores,perifericos,consoles,jogos-games,cadeiras-gamer,fones,audio,tvs,cozinha-eletro,aspiradores,geladeiras,lavadoras,ar-ventilacao,cuidados-pessoais,perfumes,maquiagem,cabelos,pele-corpo,tenis,casacos,vestidos-macacoes,blusas-camisetas,acessorios-moda,livros,literatura,hqs-mangas,colecionaveis,brinquedos,futebol-coletivos,academia,ferramentas-eletricas}',
  '{}', '{}', 40, null, 48, 2, '{}',
  '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,tampa,meia,meias,cadarco,palmilha,amostra,miniatura,mousepad,mouse pad,gift card,cartao presente,infantil,kids}')
on conflict (key) do nothing;

create or replace function public.refresh_coupon_section() returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  cs text[] := array(select distinct s.name from public.coupons c join public.stores s on s.id = c.store_id
                     where c.is_active and (c.expires_at is null or c.expires_at > now()) and s.has_products);
begin
  update public.home_sections set stores = cs where key = 'com-cupom' and stores is distinct from cs;
  -- nomes das lojas com cupom: selo "+ cupom" nos cards da home e das páginas de marca
  insert into public.home_cache (key, data, updated_at) values ('stores:coupon-names', to_jsonb(cs), now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_coupon_section() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'refresh-has-coupon';
select cron.schedule('refresh-has-coupon', '20 */3 * * *', 'select public.refresh_has_coupon(); select public.refresh_coupon_section()');

select public.refresh_coupon_section();
