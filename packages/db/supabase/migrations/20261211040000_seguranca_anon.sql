-- Segurança (10/12/2026): o papel anon (chave pública, usada só pelo Worker do site) só lê.
-- Toda escrita do site e das rotinas usa a service_role. O RLS já barrava as escritas;
-- aqui tiramos também as permissões (defesa em profundidade).

-- 1. Tabelas: anon e authenticated sem INSERT/UPDATE/DELETE/TRUNCATE
do $$
declare r record;
begin
  for r in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

-- Tabelas novas também nascem só com leitura para anon
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

-- 2. Funções internas (importação, classificação, regras do catálogo): só service_role.
-- Ficam abertas as rpc do site (search_products, search_suggest, suggest_products, featured_products,
-- category_counts, sitemap_*, bio_posts, bio_post_coupons) e as auxiliares que elas chamam
-- (norm, norm_key, f_unaccent, attr_pairs, build_search_query, correct_query).
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('refresh_product_stats', 'classify_product', 'category_for_product', 'category_for_title',
                        'extract_attrs', 'product_excluded_reason', 'product_group_key', 'product_base_title', 'is_otc',
                        'is_own_brand', 'coupon_score', 'coupon_min_purchase', 'kw_to_regex', 'html_decode', 'attrs_merge',
                        'slugify')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end $$;
