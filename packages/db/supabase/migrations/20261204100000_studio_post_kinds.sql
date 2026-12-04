-- Tipos de post do Studio: oferta (padrão), comparar lojas, comparar modelos e cupons da semana.
-- extra = dados próprios do tipo (lojas e preços, modelos comparados, lista de cupons).
alter table public.studio_posts add column if not exists kind text not null default 'oferta'
  check (kind in ('oferta', 'comparar-lojas', 'comparar-modelos', 'cupons'));
alter table public.studio_posts add column if not exists extra jsonb;
