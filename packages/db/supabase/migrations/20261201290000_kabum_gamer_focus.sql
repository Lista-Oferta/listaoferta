-- "Ofertas KaBuM!": foco sempre no universo gamer de periféricos (ordem dos tipos = prioridade).
-- As 8 vagas de cada faixa saem dos primeiros tipos; o resto é reserva.

update public.home_sections set
  hit_terms = array[
    '^headset gamer\M|^headset\M.*\mgamer\M',
    '^mouse gamer\M',
    '^teclado (mecanico|gamer)\M',
    '\m(kit|combo) gamer\M|\m(kit|combo)\M.*\m(teclado e mouse|mouse e teclado)\M.*\mgamer\M',
    '^(controle|dualsense)\M',
    '^mouse ?pad gamer\M|^mousepad\M.*\mgamer\M',
    '^(microfone|webcam)\M',
    '\m(kit|combo)\M.*\m(teclado e mouse|mouse e teclado)\M|\m(teclado e mouse|mouse e teclado)\M',
    '^jogo\M.*\m(ps5|playstation|xbox|switch)\M',
    '\mfone\M.*\m(bluetooth|tws|sem fio|wireless)\M',
    '^caixa de som\M.*\mbluetooth\M',
    '^robo aspirador\M',
    '^smartwatch\M',
    '\m(echo (dot|pop)|alexa|fire tv stick)\M'
  ],
  exclude_terms = array_remove(array_remove(exclude_terms, 'mousepad'), 'mouse pad'),
  per_category = 1, max_items = 12
where key = 'kabum-ate-500';

update public.home_sections set
  subtitle = 'Periféricos gamer, notebooks, monitores, cadeiras e consoles com preço KaBuM!',
  categories = '{notebooks,monitores,cadeiras-gamer,acessorios-gamer,perifericos,consoles,jogos-games,fones,audio,smartphones,smartwatches,tvs,tablets,aspiradores}',
  hit_terms = array[
    '^notebook gamer\M|^notebook\M.*\m(rtx|gamer)\M',
    '^monitor gamer\M',
    '^cadeira gamer\M',
    '^headset gamer\M|^headset\M.*\mgamer\M',
    '^teclado (mecanico|gamer)\M',
    '^mouse gamer\M',
    '\m(console|playstation 5|ps5 pro|xbox series|nintendo switch)\M',
    '^(controle|volante|joystick)\M',
    '^(microfone|webcam)\M',
    '\miphone\M|\mgalaxy (s|z)\d',
    '^smart ?tv\M',
    '^robo aspirador\M'
  ],
  per_category = 1, max_items = 16
where key = 'tecnologia';
