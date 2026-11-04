-- 031: regras de segurança da Medicina Preventiva. Não apaga nem altera dados existentes.
--
-- 1. Paciente não edita consulta lançada pela clínica (a tela já esconde, mas a API deixava).
-- 2. Paciente não altera os dados de um exame da clínica nem remove anexos enviados pela clínica.
-- 3. Página pública de mensagens: limites de tamanho e de quantidade por minuto/hora.
-- 4. Bucket "recordacoes": limite de tamanho e de tipo de arquivo (vale só para envios novos).

-- 1. mp_consultas: UPDATE só nas próprias (origem paciente) ou pela clínica parceira.
DROP POLICY IF EXISTS mp_consultas_update ON public.mp_consultas;
CREATE POLICY mp_consultas_update ON public.mp_consultas
  FOR UPDATE
  USING (
    (origem = 'paciente' AND mp_can_access(titular_id, auth_id))
    OR mp_parceiro_pode_acessar(titular_id)
  )
  WITH CHECK (
    (origem = 'paciente' AND mp_can_access(titular_id, auth_id))
    OR mp_parceiro_pode_acessar(titular_id)
  );

-- 2. mp_exames: trava os campos da clínica para quem não é a clínica.
CREATE OR REPLACE FUNCTION public.mp_exames_protege_clinica()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_anexo jsonb;
BEGIN
  -- Rotinas internas (service role, triggers do banco) e a própria clínica passam direto.
  IF auth.uid() IS NULL OR mp_parceiro_pode_acessar(OLD.titular_id) THEN
    RETURN NEW;
  END IF;

  IF NEW.origem IS DISTINCT FROM OLD.origem OR NEW.titular_id IS DISTINCT FROM OLD.titular_id THEN
    RAISE EXCEPTION 'Não é permitido alterar a origem deste exame';
  END IF;

  IF OLD.origem = 'clinica' AND (
       NEW.nome_exame         IS DISTINCT FROM OLD.nome_exame
    OR NEW.tipo               IS DISTINCT FROM OLD.tipo
    OR NEW.medico_solicitante IS DISTINCT FROM OLD.medico_solicitante
    OR NEW.especialidade      IS DISTINCT FROM OLD.especialidade
    OR NEW.laboratorio        IS DISTINCT FROM OLD.laboratorio
    OR NEW.data_solicitacao   IS DISTINCT FROM OLD.data_solicitacao
    OR NEW.data_hora_agendada IS DISTINCT FROM OLD.data_hora_agendada
  ) THEN
    RAISE EXCEPTION 'Os dados deste exame foram lançados pela clínica e não podem ser alterados';
  END IF;

  -- Anexos da clínica precisam continuar lá.
  FOR v_anexo IN
    SELECT a FROM jsonb_array_elements(COALESCE(OLD.arquivos, '[]'::jsonb)) a
  LOOP
    IF COALESCE(v_anexo->>'origem', OLD.origem) = 'clinica' AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(NEW.arquivos, '[]'::jsonb)) n
      WHERE n->>'path' = v_anexo->>'path'
    ) THEN
      RAISE EXCEPTION 'Anexos enviados pela clínica não podem ser removidos';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_mp_exames_protege_clinica ON public.mp_exames;
CREATE TRIGGER trg_mp_exames_protege_clinica
  BEFORE UPDATE ON public.mp_exames
  FOR EACH ROW EXECUTE FUNCTION public.mp_exames_protege_clinica();

-- 3. Mensagem pública: mesmos parâmetros, com limites.
CREATE OR REPLACE FUNCTION public.mp_enviar_mensagem_publica(
  p_titular_id uuid,
  p_pessoa_id text,
  p_mensagem text,
  p_remetente text,
  p_anonimo boolean DEFAULT false,
  p_media_url text DEFAULT NULL::text,
  p_media_tipo text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_auth_id UUID;
  v_id UUID;
  v_mensagem text := btrim(COALESCE(p_mensagem, ''));
  v_remetente text := NULLIF(btrim(COALESCE(p_remetente, '')), '');
BEGIN
  IF v_mensagem = '' THEN
    RAISE EXCEPTION 'Escreva uma mensagem';
  END IF;
  IF length(v_mensagem) > 2000 THEN
    RAISE EXCEPTION 'Mensagem muito longa (máximo 2000 caracteres)';
  END IF;
  IF v_remetente IS NOT NULL AND length(v_remetente) > 100 THEN
    RAISE EXCEPTION 'Nome muito longo';
  END IF;
  IF p_media_url IS NOT NULL AND (
       length(p_media_url) > 1000
    OR p_media_url NOT LIKE 'https://%/storage/v1/object/public/recordacoes/%'
  ) THEN
    RAISE EXCEPTION 'Arquivo inválido';
  END IF;
  IF p_media_tipo IS NOT NULL AND p_media_tipo NOT IN ('foto', 'video', 'imagem', 'image', 'audio')
     AND p_media_tipo !~ '^(image|video)/' THEN
    RAISE EXCEPTION 'Tipo de arquivo inválido';
  END IF;

  SELECT auth_id INTO v_auth_id FROM titulares WHERE id = p_titular_id;

  IF v_auth_id IS NULL AND p_pessoa_id ~ '^[0-9a-f]{8}-' THEN
    SELECT r.auth_id INTO v_auth_id
    FROM mp_rede r
    WHERE r.id = p_pessoa_id::uuid AND mp_rede_pertence_titular(r.id, p_titular_id);
  END IF;

  IF v_auth_id IS NULL THEN
    RAISE EXCEPTION 'Paciente não encontrado';
  END IF;

  IF p_pessoa_id = 'eu' THEN
    IF NOT EXISTS (SELECT 1 FROM titulares WHERE id = p_titular_id) THEN
      RAISE EXCEPTION 'Pessoa não encontrada';
    END IF;
  ELSIF p_pessoa_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    IF NOT mp_rede_pertence_titular(p_pessoa_id::uuid, p_titular_id) THEN
      RAISE EXCEPTION 'Pessoa não encontrada';
    END IF;
  ELSE
    RAISE EXCEPTION 'Pessoa inválida';
  END IF;

  -- Contra robô/spam: no máximo 10 por minuto e 60 por hora para o mesmo paciente.
  IF (SELECT count(*) FROM mp_familia_mensagens
      WHERE titular_id = p_titular_id AND criado_em > now() - interval '1 minute') >= 10
  OR (SELECT count(*) FROM mp_familia_mensagens
      WHERE titular_id = p_titular_id AND criado_em > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'Muitas mensagens em pouco tempo. Tente de novo mais tarde';
  END IF;

  INSERT INTO mp_familia_mensagens (
    titular_id, auth_id, pessoa_id, mensagem, remetente, anonimo, media_url, media_tipo
  )
  VALUES (
    p_titular_id, v_auth_id, p_pessoa_id, v_mensagem, COALESCE(v_remetente, 'Anônimo'),
    p_anonimo, p_media_url, p_media_tipo
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- 4. Bucket recordacoes: até 20MB, só foto e vídeo.
UPDATE storage.buckets
SET file_size_limit = 20971520,
    allowed_mime_types = ARRAY['image/*', 'video/mp4', 'video/webm', 'video/quicktime']
WHERE id = 'recordacoes';
