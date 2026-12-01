-- Com a regra de 2 por loja, apareceram itens mal classificados de lojas pequenas (peças, ortopedia, pet).
-- Ficam fora das vitrines de Moda e Casa.
update public.home_sections set exclude_terms = exclude_terms || '{tampa,tampas,refil,peca,pecas,reposicao,imobilizadora,ortopedica,ortopedico,pet,caes,gatos,biqueira,epi,seguranca,para nutribullet,para liquidificador}'::text[]
where key = 'moda';

update public.home_sections set exclude_terms = exclude_terms || '{refil,peca,pecas,reposicao,para refrigerador,para geladeira,refrigerador,fusivel,termostato,resistencia,rede bimetalico,caixa controle,pilao,para nutribullet,para liquidificador,tampa,tampas}'::text[]
where key = 'casa';
