-- Menu "Marcas" com todas as lojas foco (packages/db/taxonomy/lojas-foco.json, 10/12/2026):
-- vitrines ocultas marca-{slug} das que faltavam, com os tipos desejados de cada uma.
-- Lenovo não tem feed na Rakuten: a vitrine junta notebooks/tablets Lenovo de todas as lojas.
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'marca-' || v.slug, coalesce(st.name, v.title), null, 220 + v.ord, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       case when v.slug = 'lenovo-rakuten' then '{}'::text[] else array[st.name] end,
       '{}', v.minp, null, 12, 4, v.hits,
       '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,tampa,meia,meias,cadarco,palmilha,amostra,miniatura,gift card,cartao presente,sacola,embalagem}'::text[] || v.excl
from (values
  ('consul', 'Consul', 1, 150, array['\m(geladeira|refrigerador|freezer)\M', '\m(lava e seca|lavadora|maquina de lavar)\M', '\m(fogao|cooktop|forno)\M', '\m(micro-ondas|microondas)\M', '\mar condicionado\M', '\m(bebedouro|purificador)\M'], '{filtro}'::text[]),
  ('friopecas', 'Friopeças', 2, 150, array['\mar condicionado\M.*\m(inverter|split)\M', '\mar condicionado\M', '\m(geladeira|refrigerador|lava e seca|lavadora)\M', '\m(air fryer|airfryer|fritadeira|cafeteira|robo aspirador)\M', '\m(climatizador|ventilador)\M'], '{controle remoto,suporte,tubulacao,kit instalacao,capacitor,compressor,placa}'::text[]),
  ('c-a', 'C&A', 3, 60, array['\mvestido\M', '\m(jaqueta|casaco|blazer)\M', '\m(calca|jeans)\M', '\m(blusa|camisa|camiseta)\M', '\m(tenis|sandalia|bota)\M', '\m(bolsa|perfume)\M'], '{infantil,kids,bebe,cueca,calcinha,sutia,pijama}'::text[]),
  ('giuliana-flores', 'Giuliana Flores', 4, 80, array['\m(buque|rosas|orquidea|flores)\M', '\m(cesta|cesta de cafe)\M', '\m(vinho|espumante)\M', '\m(kit|presente)\M', '\m(pelucia|urso)\M'], '{vaso vazio,adubo,substrato}'::text[]),
  ('eotica', 'eÓtica', 5, 150, array['\m(ray-ban|ray ban|oakley|prada|arnette|vogue|carrera|michael kors)\M', '\moculos de sol\M', '\m(armacao|oculos de grau)\M'], '{estojo,flanela,limpa lentes,lente de contato}'::text[]),
  ('olympikus', 'Olympikus', 6, 120, array['^tenis\M.*\m(corre|ultraleve|proof|veloz|pride|eclipse)\M', '^tenis\M', '\m(jaqueta|moletom|camiseta)\M'], '{infantil,kids,juvenil,bebe,chinelo}'::text[]),
  ('lenovo-rakuten', 'Lenovo', 7, 300, array['\mnotebook\M.*\mlenovo\M', '\mlenovo\M.*\m(ideapad|thinkpad|yoga|legion|loq)\M', '\mtablet\M.*\mlenovo\M', '\mlenovo\M.*\m(tab|tablet|monitor|desktop|ideacentre)\M'], '{capa,case,pelicula,carregador,fonte,bateria,teclado para,workstation}'::text[]),
  ('oppo', 'OPPO', 8, 300, array['\m(smartphone|celular)\M', '\m(reno|oppo a)\M', '\m(enco|fone)\M'], '{capa,case,pelicula,carregador}'::text[]),
  ('cobasi', 'Cobasi', 9, 80, array['\m(racao)\M.*\m(premier|golden|royal canin|n&d|guabi)\M', '\m(cama|caminha|arranhador|casinha)\M', '\m(brinquedo|comedouro|bebedouro|fonte)\M'], '{}'::text[]),
  ('mobly-awin', 'Mobly', 10, 200, array['\m(sofa|poltrona)\M', '\m(mesa|cadeira|rack|painel|estante)\M', '\m(colchao|cama|cabeceira)\M', '\m(luminaria|tapete|espelho)\M'], '{}'::text[])
) as v(slug, title, ord, minp, hits, excl)
left join public.stores st on st.slug = v.slug
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_items = excluded.max_items, per_category = excluded.per_category,
  hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms;
