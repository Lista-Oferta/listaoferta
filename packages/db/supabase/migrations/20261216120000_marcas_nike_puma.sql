-- Marcas em destaque (16/12/2026, pedido do dono): sai a OPPO (a Awin nunca mandou feed de produtos);
-- entram Nike, Technos (já com produtos), PUMA, Riachuelo e Decathlon (aprovadas, feed ainda não chegou).
-- O site só mostra a marca quando a loja tem produtos (getFeaturedBrands em apps/web/src/lib/menu.ts),
-- então as vitrines abaixo ficam vazias e inofensivas até o feed chegar.

-- OPPO: fora das vitrines e da seleção de SEO
update public.home_sections set active = false where key = 'marca-oppo';
update public.stores set seo_quota = 0 where slug = 'oppo';

-- Vitrines ocultas marca-{slug} (BrandStrip da home e "Mais desejados" de /loja/{slug})
insert into public.home_sections (key, title, subtitle, position, active, in_chips, categories, stores, boost_stores, min_price, max_price, max_items, per_category, hit_terms, exclude_terms)
select 'marca-' || v.slug, coalesce(st.name, v.title), null, 240 + v.ord, true, false,
       array(select c.slug from public.categories c where c.parent_id is null and not c.blocked),
       array[coalesce(st.name, v.title)],
       '{}', v.minp, null, 12, 4, v.hits,
       '{capa,capinha,pelicula,suporte,cabo,adaptador,refil,peca,pecas,reposicao,tampa,meia,meias,cadarco,palmilha,amostra,miniatura,gift card,cartao presente,sacola,embalagem}'::text[] || v.excl
from (values
  ('nike', 'Nike', 1, 150,
   array['^tenis\M.*\m(air max|air force|dunk|jordan|pegasus|vomero|invincible|p-6000|cortez)\M', '^tenis\M', '\mchuteira\M', '\mcamisa\M.*\m(brasil|selecao|corinthians|psg|barcelona|chelsea|liverpool|inter de milao)\M', '\m(jaqueta|moletom|corta-vento)\M'],
   '{infantil,kids,juvenil,bebe,chinelo,bone,viseira,munhequeira}'::text[]),
  ('technos', 'Technos', 2, 150,
   array['\mrelogio\M.*\m(masculino|feminino)\M', '\msmartwatch\M', '\mrelogio\M'],
   '{pulseira avulsa,pilha,bateria,estojo}'::text[]),
  ('puma', 'PUMA', 3, 120,
   array['^tenis\M.*\m(suede|palermo|speedcat|deviate|velocity|rs-x|ca pro|caven)\M', '^tenis\M', '\mchuteira\M', '\mcamisa\M', '\m(jaqueta|moletom)\M'],
   '{infantil,kids,juvenil,bebe,chinelo}'::text[]),
  ('riachuelo', 'Riachuelo', 4, 60,
   array['\mvestido\M', '\m(jaqueta|casaco|blazer)\M', '\m(calca|jeans)\M', '\m(blusa|camisa|camiseta)\M', '\m(tenis|sandalia|bota)\M', '\m(jogo de cama|toalha|edredom)\M'],
   '{infantil,kids,bebe,cueca,calcinha,sutia,pijama}'::text[]),
  ('decathlon', 'Decathlon', 5, 80,
   array['\mbicicleta\M', '\m(barraca|mochila de trilha|saco de dormir)\M', '\m(esteira|bicicleta ergometrica|halter|anilha|banco de musculacao)\M', '^tenis\M.*\mcorrida\M', '\m(prancha|caiaque|patinete|skate)\M'],
   '{infantil,kids,bebe,camara de ar,remendo,pedal avulso}'::text[])
) as v(slug, title, ord, minp, hits, excl)
left join public.stores st on st.slug = v.slug
on conflict (key) do update set title = excluded.title, active = true, in_chips = false, categories = excluded.categories,
  stores = excluded.stores, min_price = excluded.min_price, max_items = excluded.max_items, per_category = excluded.per_category,
  hit_terms = excluded.hit_terms, exclude_terms = excluded.exclude_terms;

-- Seleção de SEO: 500 produtos por loja foco (refresh_seo_products, diário)
update public.stores set seo_quota = 500 where slug in ('nike', 'technos', 'puma', 'riachuelo', 'decathlon');
