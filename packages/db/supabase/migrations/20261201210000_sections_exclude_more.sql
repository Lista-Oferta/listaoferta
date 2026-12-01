-- Mais exclusões: itens sem apelo que escaparam do mix
update public.home_sections set exclude_terms = exclude_terms || '{suporte,suporte ergonomico}'::text[] where key = 'ate-500';
update public.home_sections set exclude_terms = exclude_terms || '{interface de audio,mixer,controladora}'::text[] where key = 'tecnologia';
