set statement_timeout = '240s';
-- Games: a categoria principal ganha palavras-chave (antes vazia: console ia para Informática por "SSD", volante para Ciclismo)
update public.categories set
  keywords = array['playstation','ps[345]','xbox','nintendo','switch 2','dualsense','dualshock','videogames?','consoles?'],
  neg_keywords = array['pijamas?','camisetas?','camisas?','meias?','bones?','pelucias?','canecas?','fantasias?','chinelos?','tenis','vestidos?','blusas?','moletons?','pantufas?','toalhas?','lencol','cobertor','mochilas?','lancheiras?','estojos?','garrafas?','copos?','quadros?','livros?','luminarias?','arandelas?','cartao de memoria','micro ?sd','lego']
where slug = 'games';

-- Consoles: título de console sempre cita o controle e às vezes um jogo; a cabeça do título decide (^jogo, ^controle, ^kit ficam fora)
update public.categories set
  neg_keywords = array['^jogos?','^kit','^controles?','capas?','case','suporte','carregador','headset','volante','cadeira','skin','pelicula','base','cabo','bolsa','midia','fone','camera','maquina','lavar','placa','interface','lavadora','refrigerador','cartao','micro ?sd','memoria','pedais','monitor']
where slug = 'consoles';

-- Jogos: "Jogo ..." no início do título, só quando a categoria Games também casou (não pega jogo de panelas/cama)
update public.categories set keywords = keywords || array['^jogos?'], require_parent = true
where slug = 'jogos-games' and not ('^jogos?' = any(keywords));

update public.categories set keywords = keywords || array['^controles?','volantes?','pedais','headsets?','arcade stick','manete','hotas']
where slug = 'acessorios-gamer' and not ('volantes?' = any(keywords));

-- "Controle sem fio" não é fio elétrico
update public.categories set neg_keywords = neg_keywords || array['sem fio','dualsense','dualshock','playstation','ps[345]','xbox','nintendo','gamer','bluetooth','controles?','headset']
where slug = 'eletrica-hidraulica' and not ('dualsense' = any(neg_keywords));

-- Reclassifica só os produtos de games (poucas centenas; o resto do catálogo não muda)
with alvo as materialized (
  select p.id, p.category_id, o.title, o.category_hint, o.store_id
  from public.products p
  join lateral (select o.title, o.category_hint, o.store_id from public.offers o where o.product_id = p.id order by o.price limit 1) o on true
  where p.offer_count > 0
    and (public.norm(p.title) ~ '\m(playstation|ps[345]|xbox|nintendo|dualsense|dualshock|console|videogame)\M' or p.root_category_id = 3)
), novo as materialized (
  select a.id, a.category_id old_id, public.classify_product(a.title, a.category_hint, a.store_id) cat from alvo a
)
update public.products p
set category_id = n.cat, root_category_id = coalesce(c.parent_id, c.id), updated_at = now()
from novo n
join public.categories c on c.id = n.cat
left join public.categories oc on oc.id = n.old_id
where p.id = n.id and n.cat is not null and n.cat is distinct from n.old_id
  and coalesce(c.parent_id, c.id) = 3                       -- só move PARA Games
  and coalesce(oc.slug, '') <> 'cadeiras-gamer';
