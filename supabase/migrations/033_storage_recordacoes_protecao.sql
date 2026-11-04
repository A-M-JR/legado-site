-- 033: protege os arquivos do bucket "recordacoes". Não apaga nenhum arquivo nem dado.
--
-- Antes havia policies "Permitir tudo" para qualquer pessoa (inclusive sem login): dava para
-- listar, sobrescrever e APAGAR qualquer foto/vídeo de recordação pela API.
--
-- Agora:
--   - enviar continua liberado (a página pública precisa); tamanho e tipo já são limitados (031);
--   - ver pela API, sobrescrever e apagar só:
--       * o admin;
--       * quem enviou o arquivo;
--       * ou, se o arquivo não está em uso por nenhuma recordação/mensagem/memória:
--           - usuário logado (a família apaga a mídia depois de apagar a recordação);
--           - visitante só nos primeiros 30 minutos (a página pública apaga o arquivo
--             quando o envio da mensagem falha, sem deixar lixo no storage).
--   Arquivo em uso por uma recordação nunca pode ser apagado ou trocado por visitante.
-- As fotos continuam abrindo normalmente pelo link público (bucket público não usa estas regras).

CREATE OR REPLACE FUNCTION public.recordacoes_arquivo_em_uso(p_nome text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.recordacoes
                 WHERE imagem_url LIKE '%/public/recordacoes/' || p_nome)
      OR EXISTS (SELECT 1 FROM public.mi_familia_memorias
                 WHERE media_url LIKE '%/public/recordacoes/' || p_nome)
      OR EXISTS (SELECT 1 FROM public.mp_familia_mensagens
                 WHERE media_url LIKE '%/public/recordacoes/' || p_nome);
$$;

CREATE OR REPLACE FUNCTION public.recordacoes_pode_mexer(p_nome text, p_owner_id text, p_criado_em timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT public.is_admin_master()
      OR (auth.uid() IS NOT NULL AND p_owner_id = auth.uid()::text)
      OR (
        NOT public.recordacoes_arquivo_em_uso(p_nome)
        AND (auth.uid() IS NOT NULL OR p_criado_em > now() - interval '30 minutes')
      );
$$;

GRANT EXECUTE ON FUNCTION public.recordacoes_arquivo_em_uso(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recordacoes_pode_mexer(text, text, timestamptz) TO anon, authenticated;

DROP POLICY IF EXISTS "Permitir tudo lt6c7e_0" ON storage.objects;
DROP POLICY IF EXISTS "Permitir tudo lt6c7e_2" ON storage.objects;
DROP POLICY IF EXISTS "Permitir tudo lt6c7e_3" ON storage.objects;

DROP POLICY IF EXISTS recordacoes_select ON storage.objects;
CREATE POLICY recordacoes_select ON storage.objects
  FOR SELECT
  USING (bucket_id = 'recordacoes'
         AND public.recordacoes_pode_mexer(name, owner_id, created_at));

DROP POLICY IF EXISTS recordacoes_update ON storage.objects;
CREATE POLICY recordacoes_update ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'recordacoes'
         AND public.recordacoes_pode_mexer(name, owner_id, created_at))
  WITH CHECK (bucket_id = 'recordacoes');

DROP POLICY IF EXISTS recordacoes_delete ON storage.objects;
CREATE POLICY recordacoes_delete ON storage.objects
  FOR DELETE
  USING (bucket_id = 'recordacoes'
         AND public.recordacoes_pode_mexer(name, owner_id, created_at));
