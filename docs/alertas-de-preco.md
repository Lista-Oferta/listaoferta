# Alertas de preço por e-mail

## Como funciona

1. **Pedido:** na página do produto, o visitante informa o e-mail e o preço que quer pagar. O padrão é 10% abaixo do menor preço.
   - `POST /api/alerta` grava em `price_alerts`.
   - Há um limite de 30 alertas ativos por e-mail e um campo-isca contra robôs.
2. **Confirmação (dupla):** o site envia um e-mail com o link `/alerta/confirmar?t=…`.
   - Sem confirmar, nada é enviado, para ninguém cadastrar o e-mail de outra pessoa.
   - Todo e-mail tem o link para cancelar: `/alerta/cancelar?t=…`.
3. **Disparo:** o worker de importação, a cada cron (3 vezes por dia), chama `due_price_alerts()`. Quando o menor preço chega ao valor pedido, envia o aviso.
   - Envia no máximo 1 aviso por alerta a cada 7 dias.
   - Disparo manual: `POST /run?task=alerts`.
4. **Sem a chave do Resend:**
   - O formulário não aparece.
   - A API responde "indisponível".
   - O worker não envia nada.

## Ativar (uma vez)

1. **Criar a conta e o domínio**
   - Crie a conta em https://resend.com. O plano gratuito permite 3.000 e-mails por mês e 100 por dia.
   - Em **Domains → Add Domain**, informe `listaoferta.com.br`.
2. **Configurar o DNS na Cloudflare**
   - O Resend mostra 3 ou 4 registros DNS (MX/TXT para SPF e DKIM).
   - Crie esses registros em **Cloudflare → DNS → Records**, com o proxy desligado (nuvem cinza).
   - Espere o domínio ficar **Verified** no Resend.
3. **Gerar a chave:** em **API Keys → Create**, crie uma chave com permissão "Sending access".
4. **Guardar a chave nos dois workers**, sem colar no chat:
   ```bash
   printf '%s' 're_...' | npx wrangler secret put RESEND_API_KEY --name listaoferta-web
   printf '%s' 're_...' | npx wrangler secret put RESEND_API_KEY --name listaoferta-ingest
   ```
5. **Remetente (opcional):** o padrão é `ListaOferta <alertas@listaoferta.com.br>`. Para mudar, defina `ALERT_FROM` nos dois workers.

O formulário aparece sozinho nas páginas de produto depois do próximo acesso, quando o cache de 10 minutos expirar.
