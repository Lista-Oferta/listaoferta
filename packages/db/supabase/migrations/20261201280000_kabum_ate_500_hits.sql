-- KaBuM até R$ 500: só tipos escolhidos (1 por tipo, na ordem), sem peças, estojos nem fones com fio.
update public.home_sections set
  hit_terms = array[
    '\mfone\M.*\m(bluetooth|tws|sem fio|wireless)\M',
    '\m(kit|combo)\M.*\m(teclado e mouse|mouse e teclado)\M|\m(teclado e mouse|mouse e teclado)\M',
    '^mouse gamer\M',
    '^teclado (mecanico|gamer)\M',
    '^headset\M',
    '\m(air ?fryer|fritadeira (eletrica|sem oleo))',
    '^robo aspirador\M',
    '^smartwatch\M',
    '^(controle|dualsense)\M',
    '^jogo\M.*\m(ps5|playstation|xbox|switch)\M',
    '^caixa de som\M.*\mbluetooth\M',
    '\m(echo (dot|pop)|alexa|fire tv stick)\M',
    '\m(power ?bank|carregador portatil)\M'
  ],
  exclude_terms = exclude_terms || '{case,estojo,escova rotativa,reservatorio,peca,pecas,para robo}'::text[],
  per_category = 1, max_items = 12
where key = 'kabum-ate-500';
