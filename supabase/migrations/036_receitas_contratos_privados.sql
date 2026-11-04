-- 036 — LGPD: fotos de receita e contratos de parceiros em bucket privado (URL assinada).
--
-- Receitas (mi_receitas / mp_receitas) passam a usar o bucket privado "mp-arquivos", que já existe
-- (012) e libera por primeira pasta = titular_id: o próprio titular, quem tem o titular na conta
-- (mi_user_titular_ids) e a clínica vinculada (mp_parceiro_pode_acessar). É o mesmo acesso que a
-- tabela de receitas dá. Caminhos: <titular_id>/receitas-mi/<arquivo> e <titular_id>/receitas-mp/<arquivo>.
--
-- Contratos vão para o bucket novo "parceiros-contratos-privado", só para admin (is_admin_master).
-- Caminho: <parceiro_id>/<arquivo>.
--
-- Não apaga nenhum arquivo nem dado. Os originais continuam nos buckets públicos até o usuário
-- confirmar a remoção. A cópia dos arquivos e a troca de URL por caminho são feitas pelo script
-- scripts/migrar-arquivos-privados.mjs, que guarda a URL antiga em _lgpd_backup_urls antes.

INSERT INTO storage.buckets (id, name, public)
VALUES ('parceiros-contratos-privado', 'parceiros-contratos-privado', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS "parceiros_contratos_privado_select" ON storage.objects;
CREATE POLICY "parceiros_contratos_privado_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'parceiros-contratos-privado' AND public.is_admin_master());

DROP POLICY IF EXISTS "parceiros_contratos_privado_insert" ON storage.objects;
CREATE POLICY "parceiros_contratos_privado_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'parceiros-contratos-privado' AND public.is_admin_master());

DROP POLICY IF EXISTS "parceiros_contratos_privado_update" ON storage.objects;
CREATE POLICY "parceiros_contratos_privado_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'parceiros-contratos-privado' AND public.is_admin_master())
  WITH CHECK (bucket_id = 'parceiros-contratos-privado' AND public.is_admin_master());

-- Sem policy de DELETE de propósito: contrato não é apagado pelo app.

-- Backup das URLs públicas antes de trocar por caminho (permite voltar atrás).
CREATE TABLE IF NOT EXISTS public._lgpd_backup_urls (
  id BIGSERIAL PRIMARY KEY,
  tabela TEXT NOT NULL,
  linha_id UUID NOT NULL,
  coluna TEXT NOT NULL,
  valor_antigo TEXT NOT NULL,
  valor_novo TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tabela, linha_id, coluna)
);

-- Só o banco (service role / postgres) mexe nessa tabela.
ALTER TABLE public._lgpd_backup_urls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._lgpd_backup_urls FROM anon, authenticated;
