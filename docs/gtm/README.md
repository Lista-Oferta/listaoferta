# GTM (GTM-5XHSZGPJ): Meta Pixel

O site não carrega o pixel direto: tudo fica no Google Tag Manager, que só carrega com consentimento
(`apps/web/src/components/Analytics.astro`). As tags do Meta exigem **ad_storage** (Marketing aceito).

## Importar
1. GTM → **Administrador** → **Importar contêiner** → arquivo `meta-pixel.json`.
2. Espaço de trabalho: o atual (ou um novo). Opção **Mesclar** → **Substituir tags, acionadores e variáveis em conflito** (atualiza as que já existem).
3. Confira em **Visualizar** (Tag Assistant) com Marketing aceito na barra de cookies, depois **Enviar/Publicar**.
4. No Gerenciador de Eventos do Meta, use o **Testar eventos** com a URL do site.

## O que entra
| Tag | Dispara em | Evento Meta |
|---|---|---|
| Meta Pixel - Base (PageView) | `lo_page_view` (o site envia logo depois do gtm.js; no próprio gtm.js as tags com consentimento não disparam) | PageView |
| Meta Pixel - ViewContent | `lo_view_item` (página de produto) | ViewContent (content_ids, valor) |
| Meta Pixel - Search | `lo_search` | Search |
| Meta Pixel - Lead | `lo_ir_para_loja` (clique para a loja, conversão principal) | Lead (valor, loja) |
| Meta Pixel - RevelarCupom | `lo_revelar_cupom` | RevelarCupom (personalizado) |
| Meta Pixel - Subscribe | `lo_generate_lead` (alerta de preço) | Subscribe |

Variáveis da camada de dados (`DLV - lo_*`) vêm do `loTrack` do site; nenhum dado pessoal
(não usar correspondência avançada com e-mail/telefone). ID do pixel na variável **Meta Pixel ID**.
