-- cada lote de 400 levava ~3 s: sobe para 1.500 (~12 s) para terminar os ~71 mil em ~4 h
select cron.schedule('produto-removido-parecido', '*/5 * * * *', $c$set statement_timeout = '120s'; select public.product_gone_match(1500)$c$);
