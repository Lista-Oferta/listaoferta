-- Guia de Natal: mais ajustes de tema (12/12/2026).
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{good girl,very good girl,la bomba,212 vip rose,olympea,idole,floratta,lily,feminina}'::text[] where key = 'ele-perfume';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{freezer,expositor,porta de vidro}'::text[] where key = 'ele-churrasco';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{cabo,carregador,fonte}'::text[] where key in ('cri-teen', 'ele-tech', 'ela-tech');
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{nobreak,galaxy tab,estabilizador}'::text[] where key = 'casa-smart';
update public.gift_guide_ideas set hit_terms = array[
  '^arvore de natal\M|\marvore\M.*\mnatal\M', '\m(pisca pisca|pisca-pisca|cordao de luz|fio de fada)\M',
  '\m(bola|bolas|enfeite|enfeites|ornamento)\M.*\mnatal\M', '\mguirlanda\M.*\m(natal|natalina|berry|pinheiro)\M|\mpresepio\M',
  '\mlego\M.*\mnatal\M', '\m(toalha|jogo americano|caminho de mesa|almofada|capa de almofada)\M.*\mnatal\M'],
  exclude_terms = exclude_terms || '{pascoa}'::text[] where key = 'casa-natal';
update public.gift_guide_ideas set exclude_terms = exclude_terms || '{monitor,gamer,mesa digitalizadora}'::text[] where key = 'casa-conforto';
