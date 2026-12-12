# Anúncios pagos na Meta (Facebook e Instagram)

Estratégia, configuração e valores dos anúncios pagos do ListaOferta. Atualizado em 12/12/2026.

## Como ganhamos dinheiro com anúncio

O ListaOferta ganha **comissão de afiliado quando a pessoa clica em "Ir para a loja" / "Ver oferta" e compra na loja**. Por isso o que importa não é a visita ao site, e sim o **clique para a loja** (evento `ir_para_loja` no site = **Lead** no pixel da Meta).

Conta de padaria (estimativa; trocar pelos números reais depois de 5–7 dias rodando):

| Etapa | Estimativa |
|---|---|
| Custo de uma visita (Brasil) | R$ 0,10 a R$ 0,40 |
| Quem chega e clica numa oferta (Lead) | 10% a 20% |
| Quem clica e compra na loja | 2% a 5% |
| Comissão média por venda | R$ 10 a R$ 20 |
| Valor de uma visita | R$ 0,05 a R$ 0,30 |

Conclusão: tráfego pago fica **perto do zero a zero**. Só aumentar o orçamento com dados mostrando que o custo por Lead se paga.

## Pixel e medição

- **Pixel / conjunto de dados:** ListaOferta, ID `1029221526892309`.
- **Instalado só pelo GTM** (`GTM-5XHSZGPJ`), nunca direto no código. Importação e passo a passo em [docs/gtm/](gtm/).
- **LGPD:** o pixel só carrega com consentimento de **Marketing** na barra de cookies. Não liberar antes do consentimento: a ANPD exige consentimento para cookie de publicidade, e a nossa política de privacidade diz isso. Para ter mais dados, o caminho é **aumentar a taxa de aceite** da barra, sem esconder o "Rejeitar". A Meta estima (modela) as conversões de quem não aceitou.
- **Eventos enviados** (`loTrack` → `dataLayer` → tags do GTM):

| Site | Meta |
|---|---|
| `lo_page_view` | PageView |
| `view_item` | ViewContent |
| `search` | Search |
| `ir_para_loja` | **Lead** (evento da otimização) |
| `revelar_cupom` | RevelarCupom (personalizado) |
| `generate_lead` (alerta de preço) | Subscribe |

- Nenhum dado pessoal vai para a Meta: sem correspondência avançada, sem e-mail.
- **CSP** (`apps/web/src/middleware.ts`): libera `connect.facebook.net` e `www.facebook.com` em `script-src`, `connect-src`, `frame-src` e `form-action`. O pixel manda eventos com URL longa (página de produto) por **formulário POST num iframe**; sem `frame-src`/`form-action` nada chegava (corrigido em 12/12/2026).
- **Testar:** Gerenciador de Eventos → ListaOferta → **Eventos de teste** → Site. Abra um produto no site (com cookies aceitos) e clique em "Ir para a loja": devem aparecer PageView, Ver conteúdo e Lead.
- **UTMs:** todo anúncio leva `utm_source=meta&utm_medium=paid&utm_campaign=<campanha>&utm_content=<criativo>`, para comparar no GA4 os cliques para loja de cada criativo.

## Contas

- Empresa (Business): 4727484967307589.
- Conta de anúncios: **ListaOferta Ads** (act 1579398874219950), BRL, fuso São Paulo, pagamento automático no cartão (cobra ao atingir o limite ou no fim do mês; não precisa pôr saldo).
- Página do Facebook: ListaOfertas. Instagram: @listaofertas.
- Domínio `listaoferta.com.br` verificado (metatag em `Base.astro`) e liberado na lista de tráfego do pixel.

## Campanha atual: "Natal 2026 - Ir para loja"

Status em 12/12/2026: **rascunho**, ainda não publicada.

| Nível | Configuração |
|---|---|
| Campanha | Objetivo **Leads** (só esse objetivo deixa otimizar pelo evento Lead do pixel; em Vendas ele não aparece) |
| Conjunto | Local da conversão Site; meta "Maximizar o número de leads"; conjunto de dados ListaOferta; evento **Lead**; Brasil, 18–65+, Advantage+ (público amplo); posicionamentos automáticos |
| Orçamento | **R$ 20/dia** no conjunto "Natal 2026 \| Brasil 18-65 \| R$20/dia" (um conjunto só: conjunto novo zera o aprendizado) (a Meta pode gastar até R$ 35 num dia, média semanal R$ 140) |
| Teto de gasto | **Conta pré-paga** com saldo de R$ 229,99 e sem recarga automática: acabou o saldo, os anúncios param. O limite de gastos da campanha não serve (mínimo R$ 300 em BRL). Com R$ 20/dia o saldo dura até ~24/12 |
| Período | 12/12/2026 até **20/12/2026 23:59** (término curto de propósito; em 20/12 estender para 31/12 junto com a troca de anúncios). A Meta não tem data por anúncio, só por conjunto |
| Anúncio 1 | **Reel Natal** (post existente do Instagram "🎁 Presentes de Natal 2026...", o mesmo de `reel/out/reel-natal.mp4`; a legenda do post vira o texto do anúncio e já tem o aviso de estoque) → home, `utm_content=reel-natal` |
| Anúncio 2 | **Imagem Presente para ela** (`reel/out/ads/presente-ela-4x5.png` no Feed, `-9x16.png` em Stories/Reels) → `/blog/natal`, `utm_content=img-presente-ela` |
| Anúncio 3 | **Imagem Gamer** (`reel/out/ads/gamer-4x5.png` e `-9x16.png`, sem tema de Natal) → home, `utm_content=img-gamer` |
| Anúncio 4 | **Reel Marcas 15s** (post existente do Instagram "As marcas que você ama...") → home, `utm_content=reel-marcas`: **desligado**, entra em 20/12 |
| UTM | `utm_source=meta&utm_medium=paid&utm_campaign=natal-2026&utm_content=...` |
| Botão | Ver detalhes |

Artes de imagem: `reel/ads/render.mjs` (HTML → Chrome headless; produtos em `reel/ads/products.json`, robô em `reel/ads/robo*.png`). A arte "Amigo secreto" foi feita mas ficou de fora para não dividir demais R$ 20/dia.

**Em 20/12 (manual, no mesmo conjunto):** estender o término para 31/12 23:59, pausar "Reel Natal" e "Imagem Presente para ela", ligar "Reel Marcas 15s"; "Imagem Gamer" continua. Se houver saldo novo, orçamento ~R$ 15/dia até 31/12 (queda de 25% pode reabrir a aprendizagem por alguns dias, mas não zera). Se ninguém mexer, o conjunto termina sozinho em 20/12 e não gasta mais.

Textos:

- **Reel Natal**: "🎄 Presente de Natal pelo menor preço! O ListaOferta compara as lojas e mostra as melhores ofertas do dia em um só lugar: perfumes, tênis, eletrônicos, games e muito mais. Compare antes de comprar. 🎁 / Oferta válida enquanto durarem os estoques." Título: "Presentes de Natal com o menor preço". Descrição: "Compare preços das grandes lojas".
- **Imagem Presente para ela**: "Perfume, maquiagem, cabelo, tênis: presentes de Natal que ela vai amar, de marcas como Carolina Herrera, Eudora e ASICS. Compare o preço das grandes lojas antes de comprar. 💝 / Oferta válida enquanto durarem os estoques." Título: "Presente que ela vai amar". Descrição: "Compare preços das grandes lojas".
- **Imagem Gamer**: "Console, mouse, headset e jogos de marcas como PlayStation, Logitech e HyperX, com o menor preço do dia. O ListaOferta compara as grandes lojas, como a KaBuM!, e você compra direto no site da loja. 🎮 / Oferta válida enquanto durarem os estoques." Título: "Setup gamer pelo menor preço". Descrição: "Compare preços das grandes lojas".
- **Reel Marcas**: "Samsung, adidas, KaBuM!, OPPO e outras grandes marcas com os menores preços do dia. O ListaOferta compara as lojas para você economizar sem perder tempo. 💸 / Oferta válida enquanto durarem os estoques." Título: "Grandes marcas com o menor preço". Descrição: "Compare preços das grandes lojas".

Nos anúncios de imagem também ficam desligados: música e animação por IA, mídia flexível, "Ajustar brilho e contraste" e "Mostrar destaques" (os dois últimos a Meta liga sozinha ao trocar a mídia; conferir em "Analisar configurações padrão").

### Por que Leads e não Tráfego

Começamos em Tráfego (visualizações da página de destino), mas isso faz a Meta buscar quem **abre** sites, não quem clica em ofertas. Como o nosso evento de conversão (clique para a loja) é frequente e barato (estimativa R$ 0,50 a R$ 2 cada), dá para juntar os ~50 eventos por semana que a Meta precisa para otimizar mesmo com R$ 15–20/dia.

### Decisões (12/12/2026, aprovadas pelo dono)

- **R$ 20/dia** no Natal; depois de 20/12 a compra online não chega antes do Natal e os anúncios de presente perdem força, por isso a troca para o Reel Marcas (serve o ano todo) no mesmo conjunto, sem perder o aprendizado.
- **Imagens junto do Reel:** a Meta não divide o orçamento igualmente, joga a verba no anúncio que vai melhor, e imagem costuma ter clique mais barato no Feed.
- **Home com faixa de Natal** (em vez de página separada ou só enfeite): faixa "🎄 Presentes de Natal" logo abaixo do topo, com ~8 produtos de presente das lojas foco e link para o post de Natal do blog, saindo sozinha depois de 25/12. Quem vem do anúncio de Natal encontra o que foi prometido; quem vem do anúncio das marcas continua vendo a home de economia. Página separada daria trabalho, dividiria o SEO e só serviria ao tráfego pago.

## Revisão do setup (12/12/2026)

Revisão feita com a skill de ads (guias da Meta atualizados em 11/12/2026), lendo campanha, conjunto, os 4 anúncios e o Gerenciador de Eventos. Outras skills de Meta Ads encontradas (kelpi-ai/meta-ads-skills, claude-ads) têm menos de 100 instalações: não usadas.

**Obs.:** nos Reels (post existente) o texto do anúncio é a **legenda do post** do Instagram; os textos dos Reels listados acima eram da versão com upload. As legendas dizem "👉 Link na bio" (no anúncio há botão); para mudar, editar a legenda no próprio Instagram (ex.: "👉 Toque em Ver detalhes").

**Pontos de atenção**

1. **Pouco Lead no pixel:** de 14/11 a 11/12 o pixel recebeu 113 PageView, 12 ViewContent e **1 Lead**. A Meta quer ~50 conversões/semana para sair do aprendizado. Normal para pixel novo que só dispara com consentimento de marketing (LGPD). Esperar "Aprendizagem limitada" no começo. **Plano B:** se após 4–5 dias a entrega estiver fraca, trocar o evento do conjunto para **ViewContent** (mais volume) e seguir medindo `ir_para_loja` no GA4.
2. **Verificação do anunciante pendente:** aviso no conjunto ("Faça a verificação obrigatória para que seus anúncios nunca sejam pausados"). Só o dono pode fazer (ver passo a passo abaixo).
3. **Padrões que a Meta liga sozinha (desligados em 12/12):** "Anúncios com vários anunciantes" (nos 4; num comparador, pôr nosso anúncio ao lado do das lojas faz a pessoa pular o ListaOferta) e "Permitir a rolagem automática no seu site" (nas imagens; a Meta rola a página de destino e pode pular o topo). **Conferir de novo em todo anúncio novo ou duplicado.**

**Conferido e certo:** objetivo Leads com evento Lead no site; público amplo Brasil com Advantage+; orçamento no conjunto, lance "Volume mais alto", sem meta de custo; aprimoramentos de IA desligados (só "Comentários relevantes"); "navegação de produtos"/destinos personalizados ausentes e "Links de site" desativado; UTM nos 4; botão "Ver detalhes"; formatos variados (2 imagens + 2 Reels); teste A/B desligado (sem volume para ler).

**Revisar em 5–7 dias (com dados):**
- Desempenho por **posicionamento** (o Advantage+ inclui Threads e Audience Network): excluir os que não geram Lead. Não excluir antes de ter dados.
- Frequência (prospecção: até 2,5 tranquilo, 2,5–4 atenção, acima de 4 trocar criativo), CTR caindo 20%+ em 7 dias = cansaço.
- Testar no celular: abrir a prévia pelo navegador do Instagram, ver se o site carrega, se a barra de cookies não atrapalha a 1ª tela e se o `ir_para_loja` chega ao GA4.
- Nota da campanha 93 com sugestão de "+8 aprimoramentos": continuam desligados por decisão do dono; só testar depois, isolado.

**Dados que faltaram na revisão:** `ir_para_loja` por dia no GA4, taxa de aceite dos cookies de marketing, meta de custo por Lead, e se o domínio está verificado no Business Manager.

### Como fazer a verificação do anunciante

1. No Gerenciador de Anúncios, abrir o conjunto de anúncios → seção **Transparência dos anúncios** → **Verificar agora**.
2. Na janela "Tarefas": **Fazer verificação individual ou de uma organização** → **Iniciar verificação**.
3. Escolher:
   - **Individual:** foto de documento oficial com foto (RG ou CNH) da pessoa que administra a conta; ou
   - **Organização:** dados da empresa (razão social, CNPJ, endereço etc.), de preferência iguais aos do cartão CNPJ.
4. Indicar quem é o **anunciante** (ListaOferta) e o **pagador** (quem paga os anúncios); o nome aparece na Biblioteca de Anúncios da Meta.
5. Aguardar a análise (a Meta diz que leva poucos minutos para enviar; a aprovação pode demorar mais). Fazer antes de publicar a campanha, para ela não ser pausada no meio.

## Regras para todo anúncio

- **Textos de defesa obrigatórios**: preço → "Oferta válida enquanto durarem os estoques."; cupom → "Sujeito a disponibilidade do lote de cupons." (nunca mostrar código de cupom no anúncio).
- **Aprimoramentos de IA da Meta desligados**: retoques de vídeo, melhorias no texto, aprimorar CTA, adicionar detalhes do produto, efeitos de vídeo, imagens complementares e variações de vídeo geradas por IA. A IA reescreve texto sem aprovação e já gerou versões com **preços inventados** (ex.: "R$ 9.999,99"). Só "comentários relevantes" pode ficar ligado. Reavaliar "Aprimorar CTA" em janeiro, com a campanha estável.
- **Trocar o objetivo da campanha apaga os criativos** (vídeo, textos, URL, UTM) e redefine orçamento, datas e às vezes a localização. Depois de trocar, revisar tudo.
- Nunca publicar nem aumentar gasto sem ok do dono.
- Público amplo (Brasil, Advantage+) com orçamento baixo; não fechar público.
- Aumentar orçamento no máximo **+20% a cada 3–4 dias**; subir de uma vez reinicia o aprendizado e o custo dispara.

## Escala de orçamento

| Fase | Orçamento | Quando |
|---|---|---|
| Teste | R$ 15–20/dia | primeiros 5–7 dias |
| Aumento | +20% a cada 3–4 dias | se o custo por Lead (clique para loja) ficar abaixo do que cada clique rende em comissão |
| Teto de Natal | R$ 50/dia | até 20/12 |

## O que acompanhar

- No Gerenciador de Anúncios: **custo por Lead**, CTR, frequência, gasto por anúncio.
- No GA4: `ir_para_loja` por `utm_content` (reel-natal × reel-marcas × imagem-natal).
- Nas redes de afiliados (Lomadee/Awin): vendas e comissão do período.
- **Revisão em 5–7 dias:** pausar o criativo pior, decidir se sobe o orçamento.

## Próximos passos (janeiro)

- Campanha contínua com o Reel Marcas (e novos criativos de marcas: Samsung, KaBuM!, adidas).
- **Remarketing** de quem visitou e não clicou numa oferta (público ainda pequeno em dezembro).
- **subid nos links de afiliado** com o criativo de origem, para ver a comissão real de cada anúncio (hoje só vemos o clique).
- API de Conversões (servidor, no `/go/`) para não perder Lead por bloqueador de anúncio; continua exigindo consentimento.
- Testar "Aprimorar CTA" isolado.
