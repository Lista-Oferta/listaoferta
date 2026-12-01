-- Tênis de verdade na "Até R$ 500": "tenis" seguido de tipo ou marca (não pega "tênis de mesa" nem livros).
update public.home_sections set
  boost = boost || '{tenis (masculino|feminino|infantil|unissex|esportivo|casual|corrida|caminhada|academia|nike|adidas|olympikus|puma|mizuno|asics|fila|vans|converse|new balance|under armour|skechers|reebok|kappa|umbro|everlast)}'::text[],
  per_category = 3
where key = 'ate-500';
