-- Bloqueios "limite" do Carrefour vinham do max_products = 0; com o filtro de eletro, voltam a poder entrar
delete from public.offer_blocks b using public.stores s
where s.id = b.store_id and s.slug = 'carrefour' and b.reason = 'limite';
