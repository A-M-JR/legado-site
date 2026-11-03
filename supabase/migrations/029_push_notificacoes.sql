-- 029: Notificações push (PWA) no celular.
--
-- Fluxo: o app inscreve o aparelho (push_registrar) → toda linha nova em mi_notificacoes,
-- mp_notificacoes ou parceiro_notificacoes dispara push_notificar() → pg_net faz POST em
-- /api/push (Vercel) → a função descobre quem deve receber e entrega via Web Push.
--
-- Endereço e segredo do webhook ficam no Vault (nunca no código):
--   push_webhook_url     ex.: https://legadoeconforto.com.br/api/push
--   push_webhook_secret  igual a PUSH_WEBHOOK_SECRET na Vercel
-- Sem esses dois segredos o gatilho não faz nada (a notificação no sininho segue normal).
-- Configure com: node scripts/configurar-push.mjs

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ==================== inscrições (um registro por aparelho/navegador) ====================
CREATE TABLE IF NOT EXISTS public.push_inscricoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_inscricoes_auth ON public.push_inscricoes(auth_id);

ALTER TABLE public.push_inscricoes ENABLE ROW LEVEL SECURITY;

-- O cliente só lê as próprias inscrições; gravação passa pelas RPCs abaixo.
REVOKE ALL ON public.push_inscricoes FROM anon, authenticated;
GRANT SELECT ON public.push_inscricoes TO authenticated;

DROP POLICY IF EXISTS push_select ON public.push_inscricoes;
CREATE POLICY push_select ON public.push_inscricoes
  FOR SELECT TO authenticated
  USING (auth_id = auth.uid());

-- Registra (ou passa para o usuário logado) o aparelho. O endpoint é único por navegador:
-- se outra pessoa entrar no mesmo celular, o aparelho passa a ser dela.
CREATE OR REPLACE FUNCTION public.push_registrar(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF COALESCE(p_endpoint, '') !~ '^https://' THEN
    RAISE EXCEPTION 'invalid input value for endpoint';
  END IF;

  INSERT INTO public.push_inscricoes (auth_id, endpoint, p256dh, auth, user_agent)
  VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  ON CONFLICT (endpoint) DO UPDATE
    SET auth_id = EXCLUDED.auth_id,
        p256dh = EXCLUDED.p256dh,
        auth = EXCLUDED.auth,
        user_agent = EXCLUDED.user_agent,
        atualizado_em = now();
END;
$$;

-- Remove o aparelho (botão "Desativar" ou ao sair). Quem tem o endpoint é o próprio navegador.
CREATE OR REPLACE FUNCTION public.push_remover(p_endpoint text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.push_inscricoes WHERE endpoint = p_endpoint;
$$;

REVOKE ALL ON FUNCTION public.push_registrar(text, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.push_remover(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.push_registrar(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.push_remover(text) TO authenticated;

-- ==================== gatilho: notificação nova → /api/push ====================
CREATE OR REPLACE FUNCTION public.push_notificar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_url text;
  v_segredo text;
BEGIN
  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'push_webhook_url';
  SELECT decrypted_secret INTO v_segredo FROM vault.decrypted_secrets WHERE name = 'push_webhook_secret';
  IF v_url IS NULL OR v_segredo IS NULL THEN
    RETURN NEW;
  END IF;

  -- pg_net é assíncrono: o INSERT da notificação não espera a entrega.
  PERFORM net.http_post(
    url := v_url,
    body := jsonb_build_object('tabela', TG_TABLE_NAME, 'registro', to_jsonb(NEW)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_segredo),
    timeout_milliseconds := 8000
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Push é extra: nunca impedir a notificação de ser gravada.
  RAISE WARNING 'push_notificar: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.push_notificar() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_push_mi_notificacoes ON public.mi_notificacoes;
CREATE TRIGGER trg_push_mi_notificacoes
  AFTER INSERT ON public.mi_notificacoes
  FOR EACH ROW EXECUTE FUNCTION public.push_notificar();

DROP TRIGGER IF EXISTS trg_push_mp_notificacoes ON public.mp_notificacoes;
CREATE TRIGGER trg_push_mp_notificacoes
  AFTER INSERT ON public.mp_notificacoes
  FOR EACH ROW EXECUTE FUNCTION public.push_notificar();

DROP TRIGGER IF EXISTS trg_push_parceiro_notificacoes ON public.parceiro_notificacoes;
CREATE TRIGGER trg_push_parceiro_notificacoes
  AFTER INSERT ON public.parceiro_notificacoes
  FOR EACH ROW EXECUTE FUNCTION public.push_notificar();
