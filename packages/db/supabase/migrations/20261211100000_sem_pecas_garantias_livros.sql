-- 1. Sem peças de reposição, garantias estendidas e serviços de instalação (Consul, Brastemp, Friopeças...):
--    código Whirlpool no nome (W1xxxxxxx, 326xxxxxx, 600000xxx) ou "… para geladeira/fogão/máquina de lavar…"
--    (móveis "armário para micro-ondas", "tampo para cooktop" ficam).
create or replace function public.product_excluded_reason(
  p_title text, p_category bigint, p_root bigint, p_image text, p_created timestamptz)
returns text
language sql stable
set search_path = public
as $$
  select case
    when exists (select 1 from public.categories c where c.blocked and c.id in (p_category, p_root)) then 'categoria'
    when 130 in (p_category, p_root)
         and public.norm(p_title) ~ '\m(cervejas?|chope|chopp|beer|pilsen|lager|ice|beats|drinks? prontos?|hard seltzer|energetico|refrigerante|suco|agua|kombucha|sem alcool|zero alcool|latas?|long neck)\M'
         then 'categoria'
    when public.norm(p_title) ~ '\m(garantia estendida|instalacao (refrigerador|lavadora|faixa|fogao|ar|cooktop|lava|micro|forno|secadora|purificador|coifa|depurador))'
         then 'servico'
    when public.norm(p_title) ~ '(w1\d{7}|3260\d{5}|6000000\d{2})'
      or (public.norm(p_title) ~ '\mpara (a |o )?(geladeira|refrigerador|freezer|frigobar|fogao|cooktop|forno|micro-?ondas|microondas|maquina de lavar|lavadora|lava.loucas|secadora|ar.condicionado|split|purificador|bebedouro|cervejeira|climatizador|depurador|coifa)'
          and public.norm(p_title) !~ '^(armario|tampo|balcao|paneleiro|gabinete|nicho|cozinha|kit cozinha|bancada|movel|bomba usb)')
         then 'peca'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude/medicamentos')
         and not public.is_otc(p_title) then 'receita'
    when exists (select 1 from public.categories c where c.id = p_category and c.path = 'saude')
         and public.norm(p_title) ~ '\m(\d+ ?mg|comprimidos?|capsulas?|drageas?|ampolas?|injetavel|xarope|gotas)\M'
         and not public.is_otc(p_title) then 'receita'
    when (p_image is null or p_image = '' or p_image like '%noimage%')
         and p_created < now() - interval '2 days' then 'sem_foto'
  end;
$$;
revoke execute on function public.product_excluded_reason(text, bigint, bigint, text, timestamptz) from public, anon, authenticated;
grant execute on function public.product_excluded_reason(text, bigint, bigint, text, timestamptz) to service_role;

-- 2. "Livros mais vendidos": só livros (sem caderno, planner, agenda, álbum, organizador, livro técnico)
--    e os títulos em alta primeiro (lista Nielsen/PublishNews 2026 + séries que vendem o ano todo)
update public.home_sections
set exclude_terms = array['caderno', 'cadernos', 'brochurao', 'planner', 'agenda', 'album', 'albuns', 'figurinha', 'figurinhas',
                          'organizador', 'organizadores', 'aparador', 'fichario', 'sketchbook', 'bloco', 'estojo', 'marcador', 'marca pagina',
                          'papelaria', 'adesivo', 'adesivos', 'colorir', 'codigo civil', 'codigo penal', 'vade mecum', 'legislacao', 'apostila', 'concurso'],
    hit_terms = array[
      '\mverity\M', '\mpsicologia financeira\M', '\mhora da estrela\M', '\mmira no amor\M', '\mprincesa desastrada\M',
      '\maventuras de mike\M', '\mquarta asa\M', '\mcorte de espinhos\M', '\mhabitos atomicos\M', '\mcafe com deus pai\M',
      '\mtudo e rio\M', '\mtorto arado\M', '\mbiblioteca da meia.noite\M', '\mmais esperto que o diabo\M', '\me assim que acaba\M',
      '\mpai rico\M', '\msilvercloak\M', '\mharry potter\M', '\mdiario de um banana\M', '\mpequeno principe\M',
      '\msenhor dos aneis\M', '\mpercy jackson\M', '\m1984\M', '\mcrepusculo\M'],
    max_items = greatest(coalesce(max_items, 16), 16)
where key = 'livros';
