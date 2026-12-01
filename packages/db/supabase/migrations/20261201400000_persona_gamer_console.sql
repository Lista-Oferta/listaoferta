-- Gamer: "console" só quando o título começa assim (headset "para PC, PlayStation" não é console)
update public.home_sections set hit_terms = array[
  '^jogo\M.*\m(ps5|playstation|xbox|switch)\M',
  '^(console|bundle console|playstation 5|ps5 pro|xbox series|nintendo switch)\M',
  '^headset\M.*\mgamer\M|^headset gamer\M',
  '^mouse gamer\M',
  '^teclado (mecanico|gamer)\M',
  '^(controle|dualsense)\M',
  '^cadeira gamer\M',
  '^monitor gamer\M'
] where key = 'persona-gamer';
