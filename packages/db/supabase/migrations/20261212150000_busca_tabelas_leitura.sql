-- O autocomplete (/api/suggest) roda com o papel anon: as tabelas novas da busca precisam de leitura,
-- como search_synonyms (só leitura; anon continua sem INSERT/UPDATE/DELETE).
grant select on public.search_phrases, public.search_stopwords to anon, authenticated;
drop policy if exists "public read" on public.search_phrases;
create policy "public read" on public.search_phrases for select using (true);
drop policy if exists "public read" on public.search_stopwords;
create policy "public read" on public.search_stopwords for select using (true);
