-- 037 — LGPD: fecha o bucket antigo "parceiros-contratos".
-- Os contratos em uso já estão em "parceiros-contratos-privado" (036) e os originais copiados foram
-- removidos com a confirmação do usuário. Sobram arquivos antigos sem parceiro ligado: não são
-- apagados aqui, só deixam de ser públicos (link público e listagem passam a ser recusados).
-- Admin continua podendo ler esses restos, caso precise recuperar algum.
-- Não apaga nenhum arquivo nem dado.

UPDATE storage.buckets SET public = false WHERE id = 'parceiros-contratos';

DROP POLICY IF EXISTS "Acesso público de leitura" ON storage.objects;
DROP POLICY IF EXISTS "Permitir leitura de contratos para todos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir upload de contratos para autenticados" ON storage.objects;

DROP POLICY IF EXISTS "parceiros_contratos_antigo_admin_select" ON storage.objects;
CREATE POLICY "parceiros_contratos_antigo_admin_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'parceiros-contratos' AND public.is_admin_master());
