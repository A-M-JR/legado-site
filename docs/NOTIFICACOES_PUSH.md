# Notificações push no celular (PWA)

Tudo que cai no sininho (Melhor Idade, Medicina Preventiva, painel do parceiro) também toca no celular,
mesmo com o app fechado, para quem ativou "Avisos no celular".

## Como funciona

```
INSERT em mi_notificacoes / mp_notificacoes / parceiro_notificacoes
  → gatilho push_notificar() (migration 029) → pg_net POST /api/push  [x-push-secret]
  → api/push.ts descobre quem recebe e envia via Web Push (VAPID)
  → public/sw.js mostra a notificação; ao tocar, abre o `link` da notificação
```

Quem recebe (mesmo critério do sininho):

| Tabela | Destinatários |
|---|---|
| `parceiro_notificacoes` | `usuarios_app` do parceiro com papel `parceiro_admin`/`parceiro_operador`, que não estejam inativos |
| `mi_notificacoes`, `mp_notificacoes` com `titular_id` | titular + todos os `usuarios_app` ligados ao titular (família) |
| idem, sem `titular_id` | só o `auth_id` da linha |

Arquivos: `supabase/migrations/029_push_notificacoes.sql`, `api/push.ts`, `public/sw.js`,
`src/lib/push.ts`, `src/components/AtivarNotificacoes.tsx` (cartão dentro do sininho).

## Ativar em produção (uma vez)

1. **Chaves**: `node scripts/configurar-push.mjs`. Gera `VAPID_*` e `PUSH_WEBHOOK_SECRET` no `.env` local (não versionado).
2. **Vercel** → Settings → Environment Variables (Production), copiando do `.env`:
   `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_WEBHOOK_SECRET`
   e `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → secret key `sb_secret_…`; a `service_role` antiga, em "View legacy API keys", também funciona). Depois faça o redeploy.
3. **Banco**: `npm run db:migrate` (aplica a 029) e `node scripts/configurar-push.mjs --vault`
   (grava `push_webhook_url` e `push_webhook_secret` no Vault).

Sem o passo 3 o gatilho não faz nada; o sininho continua funcionando normalmente.

## Testar

- No celular, abra o app, toque no sininho → **Ativar notificações** → **Enviar teste**.
- **Android/Chrome**: funciona direto no navegador (instalar é opcional).
- **iPhone (iOS 16.4+)**: só funciona com o site na Tela de Início (Compartilhar → Adicionar à Tela de Início),
  aberto pelo ícone. O cartão mostra essa instrução quando precisa.
- Se não chegar: Supabase → `select * from net._http_response order by created desc limit 10` mostra a resposta do `/api/push`;
  logs da função na Vercel mostram falhas de envio.

## Detalhes

- Ao sair da conta, o aparelho é removido (`esquecerAparelho`), para não receber avisos de outra pessoa.
- Aparelhos que o serviço de push dá como inexistentes (HTTP 404/410) são apagados sozinhos.
- A notificação só abre caminhos do próprio site (`/…`); links externos são trocados pela tela inicial do módulo.
- Trocar as chaves VAPID invalida as inscrições antigas: cada pessoa precisa tocar em "Ativar" de novo.
