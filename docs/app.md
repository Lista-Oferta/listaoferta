# API do app e login por e-mail: como ligar

O app de celular (`listaoferta-app`) só conversa com o site, pelas rotas `/api/app/*` (código em
`apps/web/src/pages/api/app/`, `lib/app-api.ts` e `lib/app-auth.ts`). Resumo das rotas e do que cada uma
reaproveita: [base-de-conhecimento.md](base-de-conhecimento.md), seção "API do app". Contrato (formato
de cada resposta): `listaoferta-app/docs/api-app.md`.

**Ofertas, busca, cupons e jogos funcionam assim que o código for publicado** (usam as chaves que o site já tem).
**O login precisa da configuração abaixo**, feita uma vez, no painel do Supabase.

## 1. Banco: tabela de perfis

Migração `packages/db/supabase/migrations/20261213120000_app_perfis.sql`: cria `public.profiles` (nome do
perfil, 1 por conta) e o gatilho que cria o perfil junto com a conta. RLS sem políticas: só a chave de
serviço acessa. Aplicar **antes** de publicar o código:

```bash
cd packages/db
supabase db push --remote
```

## 2. Supabase Auth (painel do Supabase → Authentication)

Os nomes dos menus mudam de vez em quando; procure pelos itens abaixo.

1. **Provedor de e-mail** (Sign In / Providers → Email): ligado. "Confirm email" ligado.
   "Allow new users to sign up" ligado (o primeiro código cria a conta).
2. **Código** (no mesmo lugar): tamanho do código (Email OTP Length) = **6** (o app espera 6 dígitos);
   validade (Email OTP Expiration) = **600** segundos (10 min).
3. **Modelos de e-mail** (Emails → Templates): o login usa o código, não o link. Troque **"Magic Link"** e
   **"Confirm signup"** (o 1º acesso usa este) pelo texto abaixo. O importante é o `{{ .Token }}`.

   Assunto: `Seu código para entrar no ListaOferta: {{ .Token }}`

   ```html
   <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;color:#03183a">
     <h2 style="margin:0 0 12px">Seu código para entrar</h2>
     <p style="margin:0 0 16px">Digite este código no app do ListaOferta:</p>
     <p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#fff9ee;border:2px dashed #f7a401;border-radius:12px;padding:16px;text-align:center;margin:0 0 16px">{{ .Token }}</p>
     <p style="margin:0;font-size:13px;color:#64748b">O código vale por 10 minutos. Se não foi você, ignore este e-mail.</p>
   </div>
   ```

4. **Envio de e-mail (SMTP próprio)** (Emails → SMTP Settings): o SMTP padrão do Supabase manda pouquíssimos
   e-mails por hora e só serve para teste. Use o **Resend**, que o site já usa nos alertas de preço:
   - Host `smtp.resend.com`, porta `465`, usuário `resend`, senha = uma chave de API do Resend
     (crie uma só para isso no painel do Resend, com permissão de envio);
   - Remetente: um endereço do domínio já verificado no Resend, por exemplo `ListaOferta <conta@listaoferta.com.br>`.
5. **Limites** (Rate Limits): depois do SMTP próprio, ajuste "e-mails por hora" (ex.: 100) e mantenha o
   limite de verificações. O Worker também limita por IP (`AUTH_LIMITER`, 10 por minuto).

## 3. Publicar

1. Pull Request da branch `feat/api-app` → revisão → merge na `main` (a Cloudflare publica sozinha).
   O `AUTH_LIMITER` vem junto no `wrangler.jsonc`; as chaves (`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
   já estão configuradas no Worker.
2. Conferir:
   ```bash
   node apps/web/scripts/smoke.mjs
   curl -s https://www.listaoferta.com.br/api/app/home | head -c 300
   curl -s -X POST https://www.listaoferta.com.br/api/app/auth/codigo -H "content-type: application/json" -d '{"email":"SEU_EMAIL"}' -w "%{http_code}\n"
   ```
   O último deve responder `204` e o código chegar no seu e-mail.

## 4. Ligar o app na API

No app, arquivo `.env.local` (não vai para o Git):

```
EXPO_PUBLIC_USE_MOCK=0
EXPO_PUBLIC_API_URL=https://www.listaoferta.com.br/api/app
```

Para testar antes de publicar, com o site rodando no computador (`cd apps/web && npx astro dev --port 4321`,
usa o `.dev.vars`): `EXPO_PUBLIC_API_URL=http://localhost:4321/api/app`. **Atenção:** o `.dev.vars` aponta
para o banco de produção, então o login local cria contas de verdade e manda e-mails de verdade.

## 5. LGPD e lojas de aplicativos

- Atualizar `/privacidade`: o app guarda o e-mail (conta) e o nome do perfil, se a pessoa preencher.
- Apagar conta: a rota `DELETE /api/app/eu` já existe (apaga a conta e o perfil). Falta o botão no app e
  citar o app em `/exclusao-de-dados` (o Google Play exige as duas coisas para apps com conta).

## 6. Link de teste do app na web

O app também roda no navegador em **https://listaoferta-app.listaoferta-web.workers.dev** (Worker
`listaoferta-app`, só arquivos estáticos, como o Studio), com dados reais e login de verdade. Publicar uma
versão nova: no repositório do app, `npm run deploy:web`. O login só aceita chamadas da versão web vindas
desse endereço e do `localhost` (`APP_ORIGIN` em `lib/app-api.ts`): mudou o endereço, atualize lá.
