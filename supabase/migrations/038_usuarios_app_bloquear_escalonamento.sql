-- 038 — Segurança: impede que a equipe da clínica mude o próprio papel (ou o de colegas).
--
-- Problema: a policy ua_update (022) deixava qualquer membro ativo da equipe (inclusive
-- parceiro_operador) atualizar qualquer linha de usuarios_app do mesmo parceiro, e o
-- WITH CHECK só barrava 'admin_master'/'admin'. Uma operadora podia, por fora da tela,
-- fazer UPDATE usuarios_app SET role = 'parceiro_admin' na própria linha.
-- Além disso, ua_insert deixava qualquer conta recém-criada se vincular como
-- parceiro_operador de QUALQUER clínica (auto-provisionamento).
--
-- Correção:
--   1) Gatilho: fora do admin master, ninguém altera role, parceiro_id, auth_id ou titular_id.
--      Linhas da equipe (parceiro_admin/parceiro_operador) só podem ser alteradas pelo
--      parceiro_admin da clínica, nunca a própria linha, e nunca a de outro parceiro_admin.
--   2) INSERT de parceiro_operador só pelo parceiro_admin, na própria clínica
--      (o frontend passa a gravar o vínculo com a sessão do admin restaurada).
-- Idempotente. Não apaga dados.

-- ==================== helper ====================
CREATE OR REPLACE FUNCTION public.mp_is_parceiro_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios_app
    WHERE auth_id = auth.uid()
      AND role = 'parceiro_admin'
      AND COALESCE(status, 'ativo') = 'ativo'
      AND parceiro_id IS NOT NULL
  );
$$;

REVOKE ALL ON FUNCTION public.mp_is_parceiro_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mp_is_parceiro_admin() TO authenticated;

-- ==================== gatilho de proteção ====================
CREATE OR REPLACE FUNCTION public.usuarios_app_proteger_perfil()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Sem usuário logado = service role / SQL Editor / migrations. Admin master: livre.
  IF auth.uid() IS NULL OR public.is_admin_master() THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role
     OR NEW.parceiro_id IS DISTINCT FROM OLD.parceiro_id
     OR NEW.auth_id IS DISTINCT FROM OLD.auth_id
     OR NEW.titular_id IS DISTINCT FROM OLD.titular_id THEN
    RAISE EXCEPTION 'Sem permissão para alterar o perfil ou o vínculo deste usuário.'
      USING ERRCODE = '42501';
  END IF;

  IF OLD.role IN ('parceiro_admin', 'parceiro_operador') THEN
    IF NOT public.mp_is_parceiro_admin()
       OR OLD.auth_id = auth.uid()
       OR OLD.role = 'parceiro_admin' THEN
      RAISE EXCEPTION 'Só o administrador da clínica pode alterar contas da equipe.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.usuarios_app_proteger_perfil() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_usuarios_app_proteger_perfil ON public.usuarios_app;
CREATE TRIGGER trg_usuarios_app_proteger_perfil
  BEFORE UPDATE ON public.usuarios_app
  FOR EACH ROW EXECUTE FUNCTION public.usuarios_app_proteger_perfil();

-- ==================== INSERT ====================
-- titular: auto-cadastro (sessão do novo usuário) ou equipe/admin logados — como antes.
-- parceiro_operador: só o parceiro_admin, na própria clínica.
-- parceiro_admin / familiar / admin: só admin master.
DROP POLICY IF EXISTS ua_insert ON public.usuarios_app;
CREATE POLICY ua_insert ON public.usuarios_app
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin_master()
    OR (
      role = 'titular'
      AND (auth_id = auth.uid() OR public.mp_parceiro_do_usuario() IS NOT NULL)
    )
    OR (
      role = 'parceiro_operador'
      AND public.mp_is_parceiro_admin()
      AND parceiro_id = public.mp_parceiro_do_usuario()
    )
  );
