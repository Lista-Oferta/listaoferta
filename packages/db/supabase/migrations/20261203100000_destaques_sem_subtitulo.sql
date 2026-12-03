-- tira o subtítulo dos Destaques do dia (texto das personas não aparece para o visitante)
update public.home_sections set subtitle = '' where key = 'destaques';
