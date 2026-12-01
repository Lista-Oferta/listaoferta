-- =========================================================
-- Verificador de links das ofertas (apps/ingest/scripts/check-links.ts, GitHub Actions diário)
-- link_checked_at: última conferência; link_dead_at: a página da loja deu 404/410 (produto retirado).
-- Oferta com link morto fica fora do estoque mesmo que o feed da loja diga que existe
-- (alguns feeds, como o da Lomadee, continuam mandando produtos retirados).
-- =========================================================
alter table public.offers add column if not exists link_checked_at timestamptz;
alter table public.offers add column if not exists link_dead_at timestamptz;

create or replace function public.offers_dead_link_guard() returns trigger
language plpgsql as $$
begin
  if new.link_dead_at is not null then
    new.in_stock := false;
  end if;
  return new;
end $$;

drop trigger if exists offers_dead_link_guard on public.offers;
create trigger offers_dead_link_guard
  before insert or update on public.offers
  for each row execute function public.offers_dead_link_guard();

-- fila do verificador: as nunca conferidas primeiro, depois as mais antigas
create index if not exists offers_link_checked_idx on public.offers (link_checked_at nulls first);
