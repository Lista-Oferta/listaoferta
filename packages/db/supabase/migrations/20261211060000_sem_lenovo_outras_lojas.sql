-- Lenovo só com produto da própria loja (pedido do dono): sem feed na Rakuten, sai a vitrine
-- que juntava notebooks Lenovo de outras lojas. A página /loja/lenovo-rakuten fica só com os cupons.
update public.home_sections set active = false where key = 'marca-lenovo-rakuten';
delete from public.home_cache where key = 'section:marca-lenovo-rakuten';
