-- Reclassificação em lote com tempo limite próprio (o padrão da API é curto demais com o catálogo grande)
alter function public.classify_products_batch(uuid, int, boolean) set statement_timeout = '60s';
