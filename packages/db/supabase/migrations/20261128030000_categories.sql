-- =========================================================
-- Categorias próprias + classificação automática por palavras-chave
--   - categories.keywords: termos normalizados (minúsculas, sem acento) que identificam a categoria
--   - categories.priority: menor = testado antes (acessórios antes do produto principal,
--     para "capa para celular" não cair em Celulares)
--   - produto novo sem categoria é classificado no INSERT (trigger)
--   - classify_products() reclassifica em lote os produtos sem categoria
-- Para ajustar: edite keywords/priority no Table Editor e rode  select classify_products(true);
-- =========================================================

alter table public.categories
  add column if not exists keywords  text[] not null default '{}',
  add column if not exists priority  int    not null default 100,
  add column if not exists image_url text,
  add column if not exists description text;

alter table public.products
  add column if not exists category_locked boolean not null default false; -- true = categoria definida à mão

insert into public.categories (slug, name, path, sort_order, priority, image_url, description, keywords) values
  ('acessorios-celular', 'Acessórios para Celular', 'acessorios-celular', 13, 10, '/images/cat/celulares.webp',
   'Capas, películas, carregadores e cabos com o melhor preço.',
   '{capa para celular,capinha,pelicula,carregador,cabo usb,cabo tipo c,power bank,carregador portatil,suporte veicular}'),
  ('celulares', 'Celulares e Smartphones', 'celulares', 1, 20, '/images/cat/celulares.webp',
   'Compare preços de celulares e smartphones nas principais lojas.',
   '{smartphone,celular,iphone,galaxy,motorola moto,moto g,moto e,redmi,xiaomi,poco,realme}'),
  ('games', 'Games', 'games', 9, 25, '/images/cat/games.webp',
   'Consoles, jogos e acessórios gamer em oferta.',
   '{playstation,ps5,ps4,xbox,nintendo,switch,console,controle sem fio,jogo para,gamer,headset gamer}'),
  ('informatica', 'Informática', 'informatica', 2, 30, '/images/cat/informatica.webp',
   'Notebooks, monitores, periféricos e componentes.',
   '{notebook,laptop,chromebook,macbook,monitor,teclado,mouse,ssd,hd externo,pendrive,impressora,computador,pc gamer,tablet,ipad,roteador,webcam,placa de video,memoria ram}'),
  ('tv-audio', 'TV e Áudio', 'tv-audio', 3, 40, '/images/cat/tv-audio.webp',
   'Smart TVs, soundbars, caixas de som e fones.',
   '{smart tv,televisao,televisor,tv led,tv,soundbar,home theater,caixa de som,fone de ouvido,fone bluetooth,headphone,earbuds,projetor}'),
  ('eletroportateis', 'Eletroportáteis', 'eletroportateis', 5, 45, '/images/cat/eletroportateis.webp',
   'Air fryer, cafeteiras, liquidificadores e mais.',
   '{air fryer,fritadeira,liquidificador,cafeteira,batedeira,sanduicheira,panela eletrica,panela de pressao eletrica,mixer,processador de alimentos,ferro de passar,chaleira eletrica,torradeira,grill,aspirador}'),
  ('eletrodomesticos', 'Eletrodomésticos', 'eletrodomesticos', 4, 50, '/images/cat/eletrodomesticos.webp',
   'Geladeiras, fogões, máquinas de lavar e ar-condicionado.',
   '{geladeira,refrigerador,freezer,fogao,cooktop,forno,micro-ondas,microondas,maquina de lavar,lavadora,lava e seca,secadora,lava-loucas,lava loucas,ar condicionado,ar-condicionado,split,climatizador,ventilador,purificador,bebedouro,adega,coifa,depurador}'),
  ('calcados', 'Calçados', 'calcados', 7, 55, '/images/cat/calcados.webp',
   'Tênis, sapatos, sandálias e botas.',
   '{tenis,sapato,sapatenis,sandalia,chinelo,bota,coturno,mocassim,scarpin,rasteira,papete,sapatilha}'),
  ('moda', 'Moda', 'moda', 6, 60, '/images/cat/moda.webp',
   'Roupas femininas e masculinas, jeans e acessórios.',
   '{camiseta,camisa,calca,jeans,vestido,jaqueta,casaco,short,bermuda,blusa,saia,moletom,cueca,calcinha,sutia,pijama,lingerie,biquini,maio,regata,cropped,macacao,meia,bone,bolsa,mochila,carteira,cinto,oculos de sol,relogio}'),
  ('beleza', 'Beleza e Perfumaria', 'beleza', 8, 65, '/images/cat/beleza.webp',
   'Perfumes, maquiagem e cuidados com a pele e o cabelo.',
   '{perfume,colonia,eau de parfum,eau de toilette,shampoo,condicionador,mascara capilar,maquiagem,batom,rimel,hidratante,creme,serum,protetor solar,desodorante,sabonete,secador de cabelo,chapinha,prancha,barbeador,depilador}'),
  ('bebes-brinquedos', 'Bebês e Brinquedos', 'bebes-brinquedos', 11, 70, '/images/cat/bebes-brinquedos.webp',
   'Brinquedos, carrinhos, fraldas e itens para bebês.',
   '{brinquedo,boneca,boneco,lego,quebra-cabeca,pelucia,carrinho de bebe,bebe conforto,cadeirinha,fralda,berco,mamadeira,chupeta,andador}'),
  ('esporte-fitness', 'Esporte e Fitness', 'esporte-fitness', 10, 75, '/images/cat/esporte-fitness.webp',
   'Bicicletas, equipamentos de academia e suplementos.',
   '{bicicleta,bike,esteira,eliptico,halter,haltere,anilha,kettlebell,academia,whey,creatina,suplemento,bola de futebol,chuteira,patinete,skate,barraca,camping,yoga,colchonete}'),
  ('automotivo', 'Automotivo', 'automotivo', 12, 80, '/images/cat/automotivo.webp',
   'Pneus, som automotivo e acessórios para carro e moto.',
   '{pneu,pneus,aro,roda,oleo de motor,bateria automotiva,som automotivo,central multimidia,farol,lampada automotiva,capacete,motocicleta,calota,palheta}'),
  ('ferramentas', 'Ferramentas e Construção', 'ferramentas', 14, 85, '/images/cat/ferramentas.webp',
   'Ferramentas elétricas e manuais, material de construção.',
   '{furadeira,parafusadeira,serra,esmerilhadeira,lixadeira,martelete,ferramenta,jogo de chaves,chave de fenda,alicate,trena,nivel,torneira,chuveiro,ducha,tinta,piso,porcelanato,compressor,gerador,lavadora de alta pressao}'),
  ('pet', 'Pet Shop', 'pet', 15, 90, '/images/cat/pet.webp',
   'Ração, petiscos e acessórios para cães e gatos.',
   '{racao,petisco,coleira,peitoral,caminha pet,arranhador,areia para gato,comedouro,bebedouro pet,cachorro,gato,pet}'),
  ('casa-decoracao', 'Casa e Decoração', 'casa-decoracao', 16, 95, '/images/cat/casa-decoracao.webp',
   'Móveis, cama, mesa, banho e decoração.',
   '{sofa,colchao,cama,box,guarda-roupa,armario,rack,painel,estante,mesa,cadeira,poltrona,luminaria,lustre,tapete,cortina,toalha,jogo de cama,lencol,edredom,travesseiro,panela,jogo de panelas,talheres,pratos,copos,organizador,espelho,quadro,vaso}')
on conflict (slug) do update set
  name = excluded.name, sort_order = excluded.sort_order, priority = excluded.priority,
  image_url = excluded.image_url, description = excluded.description, keywords = excluded.keywords;

-- Regex por categoria (pré-montada para não recompilar a cada produto): \m(termo1|termo2)\M
create or replace function public.category_for_title(p_title text) returns bigint
language sql stable
set search_path = public, extensions
as $$
  select c.id
  from public.categories c
  where cardinality(c.keywords) > 0
    and public.norm(p_title) ~ ('\m(' || array_to_string(
          array(select regexp_replace(k, '([.+*?^$()\[\]{}|\\-])', '\\\1', 'g') from unnest(c.keywords) k), '|') || ')\M')
  order by c.priority, c.sort_order
  limit 1
$$;

create or replace function public.products_classify() returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  if new.category_id is null and not new.category_locked then
    new.category_id := public.category_for_title(new.title);
  end if;
  return new;
end $$;

-- Nome alfabeticamente antes de "products_search_vector": roda primeiro, e o vetor já inclui a categoria.
drop trigger if exists products_classify on public.products;
create trigger products_classify
  before insert on public.products
  for each row execute function public.products_classify();

-- Reclassificação em lote. p_all = true refaz todos os não travados; false = só os sem categoria.
create or replace function public.classify_products(p_all boolean default false) returns int
language plpgsql security definer
set search_path = public, extensions
as $$
declare n int;
begin
  update public.products p
  set category_id = public.category_for_title(p.title)
  where not p.category_locked
    and (p_all or p.category_id is null)
    and p.category_id is distinct from public.category_for_title(p.title);
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.classify_products(boolean) from public, anon, authenticated;
grant  execute on function public.classify_products(boolean) to service_role;

-- Categorias com contagem de produtos disponíveis (menu, home)
create or replace function public.category_counts() returns table (
  id bigint, slug text, name text, image_url text, description text, sort_order int, products bigint
)
language sql stable
as $$
  select c.id, c.slug, c.name, c.image_url, c.description, c.sort_order, count(p.id) as products
  from public.categories c
  left join public.products p on p.category_id = c.id and p.offer_count > 0
  group by c.id
  order by c.sort_order
$$;

grant execute on function public.category_counts() to anon, authenticated, service_role;

create index if not exists products_category_listing_idx on public.products (category_id) where offer_count > 0;

-- Classifica o que já existe
select public.classify_products(false);
