-- Leitura pública das tabelas que o site lê com a chave pública e que ganharam RLS em 20261129230000.
-- Exceção: home_cache não expõe "search:misses" (buscas sem resultado são uso interno).
drop policy if exists "public read" on public.home_cache;
create policy "public read" on public.home_cache for select using (key <> 'search:misses');

drop policy if exists "public read" on public.product_redirects;
create policy "public read" on public.product_redirects for select using (true);

do $$
begin
  if to_regclass('public.category_attributes') is not null then
    execute 'drop policy if exists "public read" on public.category_attributes';
    execute 'create policy "public read" on public.category_attributes for select using (true)';
  end if;
end $$;
