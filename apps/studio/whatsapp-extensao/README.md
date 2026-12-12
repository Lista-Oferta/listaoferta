# ListaOferta → Canal do WhatsApp (extensão do Chrome)

A Meta não tem API para publicar em canal do WhatsApp. Esta extensão **prepara** o post no WhatsApp Web
(anexa a arte e escreve o texto com o link do produto) e **quem publica é você**, dando Enter.
Não envia nada sozinha: fica dentro do uso normal do WhatsApp.

## Instalar (uma vez)
1. Chrome → `chrome://extensions` → ligue o **Modo do desenvolvedor** (canto superior direito).
2. **Carregar sem compactação** → escolha esta pasta (`apps/studio/whatsapp-extensao`).
3. Clique no ícone da extensão → informe a **senha do Studio** (a mesma do painel) → Salvar.

## Atualizar
Depois de mudar os arquivos: `chrome://extensions` → no card da extensão, botão de **recarregar** (seta circular) → recarregue o WhatsApp Web (F5).

## Usar
1. Abra o https://web.whatsapp.com e entre no **seu canal** (aba Canais/Atualizações).
2. Clique no botão azul **🛒 ListaOferta** (canto inferior direito).
3. Escolha o post (aprovados, agendados e publicados no Studio, os mais novos primeiro) → **Preparar**.
4. Confira a arte e o texto e dê **Enter**. Os já preparados ficam marcados com ✓.

## Como funciona
- `GET /api/whatsapp` do Studio: últimos 20 posts com arte; texto = legenda (já com "Oferta válida enquanto
  durarem os estoques." / "Sujeito a disponibilidade do lote de cupons.", sem hashtags) + link do produto com
  `utm_source=whatsapp`. O código do cupom nunca vai no texto (regra do Studio).
- A arte é encaixada num **quadrado 1080×1080** antes de colar (`squareFit` em `content.js`): o WhatsApp corta em cima e embaixo as imagens altas (feed 4:5, Story/Reels 9:16) no canal; as laterais ganham a cor da borda da própria arte.
- `POST /api/whatsapp/{id}`: marca `studio_posts.extra.whatsappAt` (o ✓ da lista).
- Se o WhatsApp Web mudar e a arte não abrir, recarregue a página; se continuar, ajuste os seletores em `content.js`
  (`composer()`: caixa de mensagem do rodapé; a legenda é a caixa editável nova que aparece depois de colar a imagem).
