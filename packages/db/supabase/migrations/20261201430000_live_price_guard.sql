-- Preço conferido direto na loja (refresh-prices.ts) vale por 6 h sobre o preço do feed de afiliado,
-- que costuma chegar atrasado. A importação do feed não desfaz a correção nesse período.
create or replace function public.offers_live_price_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE'
     and old.price_checked_at is not null
     and old.price_checked_at > now() - interval '6 hours'
     and new.price_checked_at is not distinct from old.price_checked_at then
    new.price := old.price;
    new.list_price := old.list_price;
    new.in_stock := old.in_stock and new.in_stock; -- sem estoque na loja continua sem estoque
  end if;
  return new;
end $$;

drop trigger if exists offers_live_price_guard on public.offers;
create trigger offers_live_price_guard
  before update on public.offers
  for each row execute function public.offers_live_price_guard();
