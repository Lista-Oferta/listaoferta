-- Alerta de preço: quando o e-mail de confirmação foi enviado (não reenviar por 24 h; limite por e-mail/dia).
alter table public.price_alerts add column if not exists confirm_sent_at timestamptz;
