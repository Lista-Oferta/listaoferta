# Plano: deduplicação de lojas e produtos (matching)

Status: **planejado** — implementar antes de adicionar a 2ª rede de afiliado.
A etapa com IA depende de uma chave da API da Anthropic (`ANTHROPIC_API_KEY`).

## 1. Lojas: a mesma loja vinda por várias redes

Hoje `stores` guarda a rede. Mudar para:

```
stores         (loja real, única por domínio: magazineluiza.com.br)
store_sources  (store_id, network, network_store_id, commission, priority)
```

Quando o mesmo item vem por duas redes, exibimos **uma** oferta, com o link da rede de
maior comissão ou prioridade.

## 2. Produtos: cascata de matching

O site lista **produtos canônicos** (1 card por produto, N ofertas). Cada oferta nova passa por:

| Passo | Regra | Confiança |
|---|---|---|
| 1 | EAN/GTIN normalizado igual (**já implementado**) | Muito alta |
| 2 | Marca + código do modelo (ex.: `SM-S921B`) extraídos do título | Alta |
| 3 | Título similar (pg_trgm / pgvector) **e** atributos decisivos iguais (memória, voltagem, tamanho) | Média |
| 4 | Zona cinzenta → fila `match_review` → IA (seção 3) → revisão manual se a confiança for baixa | Variável |

Regras de segurança:
- **Na dúvida, não junta.** Duplicar é melhor que juntar errado: um agrupamento errado mostra um "menor preço" falso.
- **Barreira de preço:** uma oferta abaixo de ~40% da mediana do produto não entra automaticamente (evita acessórios).
- **Granularidade:** produto = modelo + atributos que mudam o preço. Cor fica agrupada.
- **Mesclar e separar** produtos depois, com redirecionamento 301 da URL antiga (`product_redirects`).

## 3. Etapa de IA (juiz de matching)

- Entrada: oferta + até 5 produtos candidatos encontrados nos passos 2–3. A IA **só escolhe** entre esses candidatos ou responde "nenhum".
- Saída estruturada (JSON validado por schema):
  `match_product_id | null`, `confidence (alta|media|baixa)`, `reason`, `brand`, `model_code`, `attributes`, `is_accessory`.
- Instruções: mesmos atributos que mudam o preço; kit, acessório, peça, recondicionado ou usado nunca casa; na dúvida, `null`; exemplos difíceis reais.
- Execução: cron a cada 4h envia a fila pela **Message Batches API** (50% do preço); na rodada seguinte lê os resultados e aplica.
- **Cache do prompt** no bloco fixo (instruções + exemplos).
- **Esforço baixo** (é classificação).
- Modelo: começar com **Claude Opus 5.5** (`claude-opus-5-5`); depois comparar com **Claude Haiku 5.5** (`claude-haiku-5-5`) no conjunto de teste e trocar se a precisão se mantiver.
- Custo estimado (10 mil decisões por mês, em lote): Opus 5.5 ≈ US$ 60; Haiku 5.5 ≈ US$ 2.

Proteções:
- O id devolvido precisa estar entre os candidatos enviados; se não estiver, a resposta é descartada.
- Toda decisão vai para `product_matches` (oferta, produto, método, confiança, justificativa, modelo) e pode ser desfeita.
- Conjunto de teste com cerca de 200 pares revisados à mão; toda mudança de prompt ou de modelo é medida nele.
- A barreira de preço vale mesmo quando a IA aprova.

## 4. Fontes de produtos (adaptadores em `packages/affiliates`)

| Fonte | Tipo |
|---|---|
| Lomadee | API (**implementado**) |
| Awin | Feeds de produtos CSV/XML (próximo, para testar o multi-fonte) |
| Rakuten Advertising | Feeds e API |
| Amazon Afiliados | API de produtos (exige vendas mínimas; confirmar a API atual) |
| Shopee Afiliados | API GraphQL |
| AliExpress Portals | API |
| Mercado Livre | API pública de itens + afiliados (verificar os termos) |

Sem raspar sites sem autorização.

## 5. Ordem de implementação

1. Migration: `store_sources`, `products.model_code`, embedding (pgvector), `product_matches`, `match_review`, `product_redirects`.
2. Motor de matching (passos 2–3) com a barreira de preço.
3. Adaptador Awin.
4. Juiz de IA (quando houver `ANTHROPIC_API_KEY`).
5. Classificação de categoria e marca (regras e depois IA) → páginas `/c/...`, `/loja/...`, `/marca/...`.
