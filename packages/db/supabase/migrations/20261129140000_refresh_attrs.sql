-- Recalcula contagens, vitrine e facetas (com atributos, preço, desconto e cupom)
set statement_timeout = 0;
select public.refresh_home_cache();
