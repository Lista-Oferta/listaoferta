-- Rotina de preços (apps/ingest/scripts/refresh-prices.ts): última conferência do preço direto na loja.
alter table public.offers add column if not exists price_checked_at timestamptz;
