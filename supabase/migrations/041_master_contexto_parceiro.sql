-- 041_master_contexto_parceiro.sql
-- Admin master pode abrir o Painel Parceiro (/admin-parceiro) "como" um parceiro escolhido,
-- com leitura e escrita. Idempotente. NÃO apaga dados.
--
-- Como funciona:
--   * O parceiro escolhido fica gravado no servidor (admin_parceiro_contexto), uma linha por
--     master, com validade. Só o próprio master grava, via RPC mp_master_definir_parceiro.
--   * Os helpers mp_parceiro_do_usuario / mp_parceiro_do_contexto / mp_is_parceiro_admin passam a
--     devolver esse parceiro APENAS quando quem chama é admin_master ativo e o contexto não venceu.
--     Para parceiros, operadores e titulares o resultado é exatamente o de antes.
--   * Todas as policies e RPCs que já usam esses helpers passam a funcionar para o master
--     sem serem reescritas.

-- ==================== tabela de contexto ====================
CREATE TABLE IF NOT EXISTS public.admin_parceiro_contexto (
  auth_id      UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  parceiro_id  UUID NOT NULL REFERENCES public.parceiros(id) ON DELETE CASCADE,
  definido_em  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expira_em    TIMESTAMPTZ NOT NULL DEFAULT now() + interval '12 hours'
);

ALTER TABLE public.admin_parceiro_contexto ENABLE ROW LEVEL SECURITY;

-- Leitura: o próprio master. Escrita só pela RPC (SECURITY DEFINER), sem policy de escrita.
DROP POLICY IF EXISTS apc_select_own ON public.admin_parceiro_contexto;
CREATE POLICY apc_select_own ON public.admin_parceiro_contexto
  FOR SELECT TO authenticated
  USING (auth_id = auth.uid() AND public.is_admin_master());

REVOKE ALL ON public.admin_parceiro_contexto FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.admin_parceiro_contexto FROM authenticated;
GRANT SELECT ON public.admin_parceiro_contexto TO authenticated;

-- Parceiro ativo do master (NULL para qualquer outro usuário ou contexto vencido).
CREATE OR REPLACE FUNCTION public.mp_parceiro_do_master()
RETURNS UUID
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT c.parceiro_id
  FROM admin_parceiro_contexto c
  WHERE c.auth_id = auth.uid()
    AND c.expira_em > now()
    AND public.is_admin_master()
  LIMIT 1
$$;

-- Define (ou limpa, com NULL) o parceiro que o master está vendo.
CREATE OR REPLACE FUNCTION public.mp_master_definir_parceiro(p_parceiro_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = '42501';
  END IF;

  IF p_parceiro_id IS NULL THEN
    DELETE FROM admin_parceiro_contexto WHERE auth_id = auth.uid();
    RETURN NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM parceiros WHERE id = p_parceiro_id) THEN
    RAISE EXCEPTION 'Parceiro não encontrado';
  END IF;

  INSERT INTO admin_parceiro_contexto (auth_id, parceiro_id, definido_em, expira_em)
  VALUES (auth.uid(), p_parceiro_id, now(), now() + interval '12 hours')
  ON CONFLICT (auth_id) DO UPDATE
    SET parceiro_id = EXCLUDED.parceiro_id,
        definido_em = EXCLUDED.definido_em,
        expira_em   = EXCLUDED.expira_em;

  RETURN p_parceiro_id;
END
$$;

REVOKE ALL ON FUNCTION public.mp_parceiro_do_master() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mp_master_definir_parceiro(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mp_parceiro_do_master() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mp_master_definir_parceiro(UUID) TO authenticated;

-- ==================== helpers (mesmo resultado de antes + ramo do master) ====================
CREATE OR REPLACE FUNCTION public.mp_parceiro_do_usuario()
RETURNS UUID
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT parceiro_id
       FROM usuarios_app
      WHERE auth_id = auth.uid()
        AND role IN ('parceiro_admin', 'parceiro_operador')
        AND COALESCE(status, 'ativo') = 'ativo'
        AND parceiro_id IS NOT NULL
      LIMIT 1),
    public.mp_parceiro_do_master()
  )
$$;

-- O master tem parceiro_id próprio (usa o app como paciente); com contexto ativo, vale o escolhido.
CREATE OR REPLACE FUNCTION public.mp_parceiro_do_contexto()
RETURNS UUID
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    public.mp_parceiro_do_master(),
    (SELECT ua.parceiro_id
       FROM usuarios_app ua
      WHERE ua.auth_id = auth.uid()
        AND ua.parceiro_id IS NOT NULL
      LIMIT 1),
    (SELECT ua.parceiro_id
       FROM usuarios_app ua
      WHERE ua.titular_id IN (SELECT mi_user_titular_ids())
        AND ua.parceiro_id IS NOT NULL
      LIMIT 1)
  )
$$;

CREATE OR REPLACE FUNCTION public.mp_is_parceiro_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios_app
    WHERE auth_id = auth.uid()
      AND role = 'parceiro_admin'
      AND COALESCE(status, 'ativo') = 'ativo'
      AND parceiro_id IS NOT NULL
  )
  OR public.mp_parceiro_do_master() IS NOT NULL;
$$;
