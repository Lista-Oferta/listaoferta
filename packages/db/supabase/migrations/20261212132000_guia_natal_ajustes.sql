-- Guia de Natal: o limite de 2 por loja segue a ordem de prioridade (antes cortava o campeão, ex.: PS5) e ajustes de tema.
create or replace function public.refresh_gift_guide(p_guide text default 'natal') returns void
language plpgsql security definer
set search_path = public, extensions
set statement_timeout = '240s'
as $$
declare
  base_excl text[] := '{capa,capinha,pelicula,suporte para,adaptador,refil,peca,pecas,reposicao,amostra,miniatura,gift card,cartao presente,sacola,embalagem,meia,meias,cadarco,palmilha,pulseira para,apostila,garantia,ebook,e-book,audiobook}';
  out jsonb;
begin
  with ideas as materialized (
    select i.*,
           coalesce((select array_agg(st.name) from public.stores st where st.slug = any(i.store_slugs)), '{}') as names,
           '\m(' || array_to_string(array(select public.norm(t) from unnest(base_excl || i.exclude_terms) t), '|') || ')\M' as excl_re,
           '(' || array_to_string(i.hit_terms, ')|(') || ')' as any_re
    from public.gift_guide_ideas i
    where i.guide = p_guide and i.active
  ),
  prods as materialized (
    select p.id, p.slug, p.title, p.store_names, p.min_price, p.max_price, p.offer_count, p.discount_pct, p.image_url,
           p.attrs ? 'marca' as has_brand, c.name as cat_name, c.slug as cat_slug, coalesce(rc.slug, c.slug) as root_slug,
           public.norm(p.title) as nt
    from public.products p
    join public.categories c on c.id = p.category_id
    left join public.categories rc on rc.id = p.root_category_id
    where p.offer_count > 0 and p.min_price >= 20
      and p.image_url is not null and p.image_url <> '' and p.image_url not like '%noimage%'
      and coalesce(p.discount_pct, 0) <= 85
      and not c.blocked and not coalesce(rc.blocked, false)
  ),
  cand as (
    select i.key, i.max_items, x.*, h.hit_idx,
           coalesce(least(x.discount_pct, 30), 0) + least(x.offer_count, 6) * 8
             + case when cardinality(x.store_names) > 1 then 20 + least(cardinality(x.store_names), 5) * 4 else 0 end
             + case when x.has_brand then 10 else 0 end as score
    from ideas i
    join prods x on x.min_price between i.min_price and i.max_price
      and (cardinality(i.store_slugs) = 0 or x.store_names && i.names)
      and (cardinality(i.category_slugs) = 0 or x.cat_slug = any(i.category_slugs) or x.root_slug = any(i.category_slugs))
      and x.nt ~ i.any_re and x.nt !~ i.excl_re
    cross join lateral (select min(t.n) as hit_idx from unnest(i.hit_terms) with ordinality t(re, n) where x.nt ~ t.re) h
    where h.hit_idx is not null
  ),
  dedup as (
    select distinct on (key, left(nt, 28)) * from cand order by key, left(nt, 28), score desc
  ),
  ranked as (
    select d.*, row_number() over (partition by key, hit_idx order by score desc) as rn_hit
    from dedup d
  ),
  capped as (
    -- até 2 por loja, contando na ordem de prioridade (rodízio dos tipos)
    select r.*, row_number() over (partition by key, case when cardinality(store_names) = 1 then store_names[1] else 'multi:' || id::text end
                                   order by rn_hit, hit_idx, score desc) as rn_store
    from ranked r
  ),
  pick as (
    select c.*, row_number() over (partition by key order by (rn_store > 2), rn_hit, hit_idx, score desc) as ord
    from capped c
  )
  select jsonb_build_object('updatedAt', now(), 'ideas', coalesce(jsonb_agg(jsonb_build_object(
           'key', i.key, 'persona', i.persona, 'label', i.label, 'emoji', i.emoji, 'alcohol', i.alcohol,
           'products', coalesce((
             select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                      'id', k.id, 'slug', k.slug, 'title', k.title, 'category', k.cat_name, 'root', k.root_slug,
                      'stores', to_jsonb(k.store_names), 'minPrice', k.min_price, 'maxPrice', k.max_price,
                      'offerCount', k.offer_count, 'discountPct', k.discount_pct, 'imageUrl', k.image_url)) order by k.ord)
             from pick k where k.key = i.key and k.ord <= i.max_items), '[]'::jsonb))
         order by i.position), '[]'::jsonb))
    into out
  from ideas i;

  insert into public.home_cache (key, data, updated_at) values ('guide:' || p_guide, out, now())
  on conflict (key) do update set data = excluded.data, updated_at = now();
end $$;
revoke execute on function public.refresh_gift_guide(text) from public, anon, authenticated;
grant execute on function public.refresh_gift_guide(text) to service_role;

update public.gift_guide_ideas set hit_terms = array[
  '\mperfume\M.*\m(sauvage|bleu de chanel|212 vip|1 million|one million|invictus|eros|acqua di gio|stronger with you|le male|ultra male|y edp|club de nuit|asad|ferrari|azzaro|carolina herrera|rabanne|armani|versace|montblanc|hugo boss|antonio banderas)\M',
  '\m(kit|estojo|combo)\M.*\m(desodorante colonia|colonia|perfume|eau de)\M.*\m(malbec|kaiak|quasar|egeo|essencial|uomini|homem|masculin[oa])\M',
  '\mperfume\M.*\mmasculino\M'],
  exclude_terms = exclude_terms || '{camiseta,camisa,bone,mochila}'::text[] where key = 'ele-perfume';
update public.gift_guide_ideas set max_price = 2500, exclude_terms = exclude_terms || '{rechaud,queijo,fondue}'::text[] where key = 'ele-churrasco';
update public.gift_guide_ideas set hit_terms = array[
  '^tenis\M.*\m(samba|campus|gazelle|superstar|handball spezial|sl 72|forum|stan smith|dunk|air force|air max|jordan|japan s|onitsuka)\M',
  '\moculos de sol\M.*\m(ray-ban|ray ban|oakley|prada|chilli beans)\M',
  '\mrelogio\M.*\m(masculino|technos|orient|casio|seiko|condor|mondaine)\M',
  '\m(jaqueta|moletom|polo)\M.*\mmasculin[oa]\M', '\m(carteira|cinto)\M.*\m(couro|masculin[oa])\M'],
  exclude_terms = exclude_terms || '{bayern,liverpool,real madrid,barcelona,manchester,juventus,arsenal,milan,psg,italia,argentina,alemanha,espanha,colombia,mexico,japao}'::text[] where key = 'ele-estilo';
update public.gift_guide_ideas set min_price = 100 where key = 'ela-perfume';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{natacao,surf,bodyboard}'::text[] where key = 'ela-cabelo';
update public.gift_guide_ideas set hit_terms = array[
  '\m(galaxy buds|airpods)\M', '\mgalaxy z flip\M|\mmoto razr\M', '\m(kindle|e-reader)\M',
  '\mgalaxy watch\M.*\m(40mm|41mm|42mm)\M', '^caixa de som\M.*\mjbl\M.*\m(go|clip|flip)\M', '\mgalaxy tab\M'],
  exclude_terms = exclude_terms || '{divertido,aprendizagem,educativo,selva}'::text[] where key = 'ela-tech';
update public.gift_guide_ideas set max_price = 1200, exclude_terms = exclude_terms || '{icons,star trek,18+,adultos}'::text[] where key = 'cri-lego';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{real madrid,barcelona,manchester,juventus,arsenal,bayern,milan,psg,liverpool,italia,argentina,alemanha,espanha,colombia}'::text[] where key = 'cri-esporte';
update public.gift_guide_ideas set max_price = 1500 where key = 'cri-teen';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{embutir}'::text[] where key = 'casa-cozinha';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{tablet,acao,action,selfie,celular,smartphone,notebook}'::text[] where key = 'casa-smart';
update public.gift_guide_ideas set hit_terms = array[
  '\m(smart tv|tv)\M.*\m(oled|neo qled|mini led|miniled|qled)\M', '\m(smart tv|tv)\M.*\m(4k|uhd)\M', '\msoundbar\M',
  '\mprojetor\M.*\m(4k|full hd|smart|home cinema|portatil|android)\M', '\mhome theater\M.*\m(bluetooth|watts|canais)\M'],
  exclude_terms = exclude_terms || '{painel,rack,estante,luzes,partylight,xga,corporativo}'::text[] where key = 'casa-cinema';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{batom,maquiagem,niina,paleta,licor}'::text[] where key = 'casa-brindar';
update public.gift_guide_ideas set hit_terms = array[
  '^arvore de natal\M|\marvore\M.*\mnatal\M', '\m(pisca pisca|pisca-pisca|cordao de luz|fio de fada)\M',
  '\m(bola|bolas|enfeite|enfeites|ornamento)\M.*\mnatal\M', '\m(guirlanda|presepio)\M', '\mlego\M.*\mnatal\M',
  '\m(toalha|jogo americano|caminho de mesa|almofada|capa de almofada)\M.*\mnatal\M'],
  exclude_terms = exclude_terms || '{funko,kit presente,perfume,desodorante,maquiagem,siage,eudora,boticario,natura,mascara capilar,cabelos}'::text[] where key = 'casa-natal';
update public.gift_guide_ideas set hit_terms = array[
  '^(jogo de cama|edredom|cobertor|manta|kit cobre leito|colcha)\M', '^(poltrona|puff|pufe)\M',
  '\mtravesseiro\M.*\m(nasa|viscoelastico|pluma)\M', '\m(difusor|vela aromatica|aromatizador|home spray)\M', '^(luminaria|abajur)\M'],
  exclude_terms = exclude_terms || '{eau de parfum,perfume,sabonete}'::text[] where key = 'casa-conforto';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{adaptil,feromonio,calmante}'::text[] where key in ('pet-cao', 'pet-gato', 'pet-passeio');
update public.gift_guide_ideas set hit_terms = array[
  '\m(e assim que acaba|comeca com a gente)\M', '\mverity\M', '\mcolleen hoover\M', '\memily henry\M',
  '\m(sete maridos de evelyn hugo|daisy jones|taylor jenkins reid)\M', '\m(a hipotese do amor|amor teoricamente|ali hazelwood)\M',
  '\m(como eu era antes de voce|jojo moyes|a selecao|kiera cass)\M', '\m(mira no amor|princesa desastrada|biblioteca da meia.noite)\M'],
  exclude_terms = exclude_terms || '{colorir,banho,reclamar}'::text[] where key = 'lei-romances';
update public.gift_guide_ideas set hit_terms = array['\mkindle\M', '\me-reader\M', '\mgalaxy tab\M', '\mluminaria\M.*\mleitura\M'],
  exclude_terms = exclude_terms || '{ovo,pascoa,divertido,aprendizagem,educativo,fisher-price,chocolate}'::text[] where key = 'lei-kindle';
