-- 040 — Medicina Preventiva: jornada cirúrgica, etapas 2 a 4 da demanda da GastroClínica.
-- Depende de: 011, 014, 029, 039. Não apaga dados existentes.
--
-- O que entra:
--   1. Régua de mensagens (mp_cirurgia_regua): modelos por clínica, contados a partir da data da
--      cirurgia ou da alta (D-1, D0, D+1…), com hora de envio e uma ação para o paciente:
--      "Li e entendi", "Quero impresso", "Já estou em casa", ir para Sintomas, pesquisa ou link.
--   2. Mensagens enviadas (mp_cirurgia_mensagens): o que cada paciente recebeu e respondeu.
--      A clínica vê quem não confirmou a leitura e as respostas das pesquisas.
--   3. Cron de hora em hora que envia as mensagens da régua.
--   4. Sinal de alarme: sintoma marcado como alarme gera aviso URGENTE para a clínica e o app
--      mostra ao paciente a orientação de procurar atendimento.
--   5. Canal de contato da clínica (WhatsApp, telefone ou ambos) e link do site da clínica.
--   6. Biblioteca de conteúdos da cirurgia (vídeos, PDFs e links).
--
-- Os textos padrão são provisórios: a clínica edita tudo no painel (Cirurgias).

-- 1. Configuração da clínica ------------------------------------------------------
ALTER TABLE mp_parceiro_config
  ADD COLUMN IF NOT EXISTS contato_canal TEXT NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN IF NOT EXISTS site_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS alarme_mensagem TEXT NOT NULL DEFAULT
    'Esse sintoma precisa de avaliação rápida. Procure o pronto-atendimento mais próximo ou ligue 192 (SAMU). A equipe da clínica já foi avisada.',
  ADD COLUMN IF NOT EXISTS cirurgia_regua_iniciada BOOLEAN NOT NULL DEFAULT false;

DO $chk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mp_parceiro_config_contato_canal_chk') THEN
    ALTER TABLE mp_parceiro_config
      ADD CONSTRAINT mp_parceiro_config_contato_canal_chk
      CHECK (contato_canal IN ('whatsapp', 'telefone', 'ambos'));
  END IF;
END
$chk$;

-- 2. Sinal de alarme nos sintomas -----------------------------------------------------
ALTER TABLE mp_sintomas_catalogo ADD COLUMN IF NOT EXISTS alarme BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE mp_registros_sintomas ADD COLUMN IF NOT EXISTS alarme BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE parceiro_notificacoes ADD COLUMN IF NOT EXISTS urgente BOOLEAN NOT NULL DEFAULT false;

-- O banco decide se o registro é de alarme (o app não consegue forçar nem esconder).
CREATE OR REPLACE FUNCTION mp_sintoma_marcar_alarme()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  NEW.alarme := COALESCE(NEW.parceiro_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(NEW.sintomas, '[]'::jsonb)) AS s
    JOIN mp_sintomas_catalogo c ON c.id::text = s->>'id'
    WHERE c.parceiro_id = NEW.parceiro_id AND c.alarme
  ), false);
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS trg_mp_sintoma_marcar_alarme ON mp_registros_sintomas;
CREATE TRIGGER trg_mp_sintoma_marcar_alarme
  BEFORE INSERT ON mp_registros_sintomas
  FOR EACH ROW EXECUTE FUNCTION mp_sintoma_marcar_alarme();

CREATE OR REPLACE FUNCTION mp_notificar_sintoma()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_nome TEXT;
  v_lista TEXT;
BEGIN
  IF NEW.parceiro_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT nome INTO v_nome FROM titulares WHERE id = NEW.titular_id;

  SELECT string_agg(item ->> 'nome', ', ')
    INTO v_lista
    FROM jsonb_array_elements(NEW.sintomas) AS item;

  INSERT INTO parceiro_notificacoes (parceiro_id, titular_id, tipo, titulo, descricao, link, referencia_id, urgente)
  VALUES (
    NEW.parceiro_id,
    NEW.titular_id,
    'sintoma',
    CASE WHEN NEW.alarme
      THEN 'URGENTE: ' || COALESCE(v_nome, 'Paciente') || ' registrou sinal de alarme'
      ELSE COALESCE(v_nome, 'Paciente') || ' registrou sintomas' END,
    COALESCE(NULLIF(v_lista, ''), NEW.observacao),
    '/admin-parceiro/sintomas',
    NEW.id,
    NEW.alarme
  );

  RETURN NEW;
END
$fn$;

-- 3. Régua de mensagens ---------------------------------------------------------------
-- perguntas (só ação "pesquisa"):
--   [{"id":"alimentando","texto":"Está conseguindo se alimentar?","tipo":"sim_nao","alerta_se":"nao"},
--    {"id":"nota","texto":"De 0 a 10…","tipo":"nota"}, {"id":"comentario","texto":"…","tipo":"texto"}]
CREATE TABLE IF NOT EXISTS mp_cirurgia_regua (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parceiro_id UUID NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
  base TEXT NOT NULL DEFAULT 'cirurgia' CHECK (base IN ('cirurgia', 'alta')),
  dias INT NOT NULL DEFAULT 0 CHECK (dias BETWEEN -30 AND 90),
  hora SMALLINT NOT NULL DEFAULT 9 CHECK (hora BETWEEN 0 AND 23),
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL DEFAULT '',
  anexo_url TEXT NOT NULL DEFAULT '',
  acao TEXT NOT NULL DEFAULT 'confirmar'
    CHECK (acao IN ('nenhuma', 'confirmar', 'impresso', 'alta', 'sintomas', 'pesquisa', 'link')),
  link_url TEXT NOT NULL DEFAULT '',
  perguntas JSONB NOT NULL DEFAULT '[]'::jsonb,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_cirurgia_regua_parceiro ON mp_cirurgia_regua(parceiro_id, ativo);

DROP TRIGGER IF EXISTS trg_mp_cirurgia_regua_touch ON mp_cirurgia_regua;
CREATE TRIGGER trg_mp_cirurgia_regua_touch
  BEFORE UPDATE ON mp_cirurgia_regua
  FOR EACH ROW EXECUTE FUNCTION mp_touch_updated_at();

ALTER TABLE mp_cirurgia_regua ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mp_cirurgia_regua_equipe ON mp_cirurgia_regua;
CREATE POLICY mp_cirurgia_regua_equipe ON mp_cirurgia_regua
  FOR ALL USING (parceiro_id = mp_parceiro_do_usuario())
  WITH CHECK (parceiro_id = mp_parceiro_do_usuario());

-- 4. Mensagens enviadas -------------------------------------------------------------
-- Cópia do modelo no momento do envio: editar o modelo depois não muda o que o paciente recebeu.
-- referencia = dia-base usado (data da cirurgia ou da alta). Se a data mudar, a régua recomeça.
CREATE TABLE IF NOT EXISTS mp_cirurgia_mensagens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cirurgia_id UUID NOT NULL REFERENCES mp_cirurgias(id) ON DELETE CASCADE,
  modelo_id UUID REFERENCES mp_cirurgia_regua(id) ON DELETE SET NULL,
  referencia DATE NOT NULL,
  titular_id UUID NOT NULL REFERENCES titulares(id) ON DELETE CASCADE,
  auth_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  parceiro_id UUID NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
  base TEXT NOT NULL,
  dias INT NOT NULL,
  titulo TEXT NOT NULL,
  texto TEXT NOT NULL DEFAULT '',
  anexo_url TEXT NOT NULL DEFAULT '',
  acao TEXT NOT NULL,
  link_url TEXT NOT NULL DEFAULT '',
  perguntas JSONB NOT NULL DEFAULT '[]'::jsonb,
  enviada_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  resposta TEXT,
  respostas JSONB,
  respondida_em TIMESTAMPTZ,
  respondida_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  pediu_impresso BOOLEAN NOT NULL DEFAULT false,
  alerta BOOLEAN NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS mp_cirurgia_mensagens_unica
  ON mp_cirurgia_mensagens(cirurgia_id, modelo_id, referencia);
CREATE INDEX IF NOT EXISTS idx_mp_cirurgia_mensagens_cirurgia
  ON mp_cirurgia_mensagens(cirurgia_id, enviada_em DESC);

ALTER TABLE mp_cirurgia_mensagens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mp_cirurgia_mensagens_select ON mp_cirurgia_mensagens;
-- Só leitura: o envio é do cron e a resposta passa pela RPC.
CREATE POLICY mp_cirurgia_mensagens_select ON mp_cirurgia_mensagens
  FOR SELECT USING (titular_id IN (SELECT mi_user_titular_ids()) OR mp_parceiro_pode_acessar(titular_id));

-- 5. Conteúdos da cirurgia (vídeos, PDFs, links) -------------------------------------
-- procedimento vazio = vale para todas; preenchido = só para cirurgias cujo procedimento contém o texto.
CREATE TABLE IF NOT EXISTS mp_cirurgia_conteudos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parceiro_id UUID NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'video' CHECK (tipo IN ('video', 'pdf', 'link')),
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  procedimento TEXT NOT NULL DEFAULT '',
  ativo BOOLEAN NOT NULL DEFAULT true,
  ordem INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_cirurgia_conteudos_parceiro ON mp_cirurgia_conteudos(parceiro_id, ativo, ordem);

ALTER TABLE mp_cirurgia_conteudos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mp_cirurgia_conteudos_select ON mp_cirurgia_conteudos;
DROP POLICY IF EXISTS mp_cirurgia_conteudos_write ON mp_cirurgia_conteudos;
CREATE POLICY mp_cirurgia_conteudos_select ON mp_cirurgia_conteudos
  FOR SELECT USING (parceiro_id = mp_parceiro_do_contexto());
CREATE POLICY mp_cirurgia_conteudos_write ON mp_cirurgia_conteudos
  FOR ALL USING (parceiro_id = mp_parceiro_do_usuario())
  WITH CHECK (parceiro_id = mp_parceiro_do_usuario());

-- 6. Régua padrão ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION mp_cirurgia_regua_inserir_padrao(p_parceiro_id UUID)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_qtd INT;
BEGIN
  INSERT INTO mp_cirurgia_regua (parceiro_id, base, dias, hora, titulo, texto, acao, perguntas)
  VALUES
    (p_parceiro_id, 'cirurgia', -1, 18, 'Sua cirurgia é amanhã',
     '{paciente}, sua cirurgia é amanhã, {data} às {hora}. Local: {hospital}.' || E'\n\n' ||
     'Jejum: {jejum}' || E'\n\n' ||
     'Leve documento com foto, carteirinha do convênio e os exames que você fez.',
     'confirmar', '[]'::jsonb),
    (p_parceiro_id, 'cirurgia', 0, 6, 'Hoje é o dia da sua cirurgia',
     'Bom dia, {paciente}! Lembre: {jejum}' || E'\n\n' ||
     'Local: {hospital}, às {hora}. A equipe da {clinica} deseja uma ótima cirurgia!',
     'confirmar', '[]'::jsonb),
    (p_parceiro_id, 'cirurgia', 1, 10, 'Orientações para a sua recuperação',
     '{paciente}, leia com calma as orientações para os próximos dias. ' ||
     'Se preferir uma cópia impressa, toque em "Quero impresso" e a clínica separa para você.',
     'impresso', '[]'::jsonb),
    (p_parceiro_id, 'cirurgia', 1, 16, 'Você já está em casa?',
     'Conte para a gente se você já recebeu alta. Assim a equipe acompanha a sua recuperação daqui para a frente.',
     'alta', '[]'::jsonb),
    (p_parceiro_id, 'alta', 1, 10, 'Como você está se sentindo?',
     'Se sentir algo diferente (dor forte, febre, sangramento, vômitos), registre na tela Sintomas. A equipe recebe na hora.',
     'sintomas', '[]'::jsonb),
    (p_parceiro_id, 'cirurgia', 4, 10, 'Como está a sua recuperação?',
     'Responda rapidinho para a equipe acompanhar a sua recuperação.',
     'pesquisa',
     '[{"id":"alimentando","texto":"Está conseguindo se alimentar?","tipo":"sim_nao","alerta_se":"nao"},
       {"id":"agua","texto":"Está conseguindo beber água?","tipo":"sim_nao","alerta_se":"nao"},
       {"id":"diarreia","texto":"Está com diarreia?","tipo":"sim_nao","alerta_se":"sim"},
       {"id":"estufado","texto":"Está se sentindo estufado(a)?","tipo":"sim_nao","alerta_se":"sim"},
       {"id":"banheiro","texto":"Está indo ao banheiro normalmente?","tipo":"sim_nao","alerta_se":"nao"},
       {"id":"observacao","texto":"Quer contar mais alguma coisa?","tipo":"texto"}]'::jsonb),
    (p_parceiro_id, 'cirurgia', 12, 10, 'Pesquisa de satisfação',
     'Sua opinião ajuda a {clinica} a cuidar cada vez melhor dos pacientes.',
     'pesquisa',
     '[{"id":"nota_atendimento","texto":"De 0 a 10, que nota você dá para o atendimento da clínica?","tipo":"nota"},
       {"id":"nota_app","texto":"De 0 a 10, que nota você dá para o acompanhamento pelo app?","tipo":"nota"},
       {"id":"comentario","texto":"Quer deixar um comentário?","tipo":"texto"}]'::jsonb);

  GET DIAGNOSTICS v_qtd = ROW_COUNT;

  INSERT INTO mp_parceiro_config (parceiro_id, cirurgia_regua_iniciada)
  VALUES (p_parceiro_id, true)
  ON CONFLICT (parceiro_id) DO UPDATE SET cirurgia_regua_iniciada = true;

  RETURN v_qtd;
END
$fn$;

REVOKE ALL ON FUNCTION mp_cirurgia_regua_inserir_padrao(UUID) FROM PUBLIC, anon, authenticated;

-- Primeira vez: cria a régua padrão. Depois disso, se a clínica apagar modelos, não recria.
CREATE OR REPLACE FUNCTION mp_cirurgia_regua_garantir(p_parceiro_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF p_parceiro_id IS NULL THEN
    RETURN;
  END IF;
  IF COALESCE((SELECT cirurgia_regua_iniciada FROM mp_parceiro_config WHERE parceiro_id = p_parceiro_id), false) THEN
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM mp_cirurgia_regua WHERE parceiro_id = p_parceiro_id) THEN
    UPDATE mp_parceiro_config SET cirurgia_regua_iniciada = true WHERE parceiro_id = p_parceiro_id;
    RETURN;
  END IF;
  PERFORM mp_cirurgia_regua_inserir_padrao(p_parceiro_id);
END
$fn$;

REVOKE ALL ON FUNCTION mp_cirurgia_regua_garantir(UUID) FROM PUBLIC, anon, authenticated;

-- Painel: p_adicionar_padrao = false só garante a régua inicial; true acrescenta os modelos padrão.
CREATE OR REPLACE FUNCTION mp_cirurgia_regua_padrao(p_adicionar_padrao BOOLEAN DEFAULT false)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_parceiro UUID := mp_parceiro_do_usuario();
BEGIN
  IF v_parceiro IS NULL THEN
    RAISE EXCEPTION 'Sem permissão';
  END IF;
  IF p_adicionar_padrao THEN
    RETURN mp_cirurgia_regua_inserir_padrao(v_parceiro);
  END IF;
  PERFORM mp_cirurgia_regua_garantir(v_parceiro);
  RETURN 0;
END
$fn$;

REVOKE ALL ON FUNCTION mp_cirurgia_regua_padrao(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mp_cirurgia_regua_padrao(BOOLEAN) TO authenticated;

-- 7. Cadastro da cirurgia também prepara a régua da clínica ---------------------------
CREATE OR REPLACE FUNCTION mp_cirurgia_apos_salvar()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_texto TEXT;
  v_paciente TEXT;
  v_clinica TEXT;
  v_quando TEXT;
  v_agora TEXT := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM HH24:MI');
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM mp_cirurgia_criar_etapas_padrao(NEW.id);
    PERFORM mp_cirurgia_regua_garantir(NEW.parceiro_id);

    SELECT split_part(COALESCE(nome, ''), ' ', 1) INTO v_paciente FROM titulares WHERE id = NEW.titular_id;
    SELECT nome INTO v_clinica FROM parceiros WHERE id = NEW.parceiro_id;
    SELECT cirurgia_boas_vindas INTO v_texto FROM mp_parceiro_config WHERE parceiro_id = NEW.parceiro_id;

    v_texto := COALESCE(NULLIF(v_texto, ''),
      'Olá {paciente}! A partir de agora a equipe da {clinica} acompanha você até a sua cirurgia{procedimento}.');
    v_texto := replace(v_texto, '{paciente}', COALESCE(NULLIF(v_paciente, ''), ''));
    v_texto := replace(v_texto, '{clinica}', COALESCE(NULLIF(v_clinica, ''), 'clínica'));
    v_texto := replace(v_texto, '{procedimento}',
      CASE WHEN NEW.procedimento <> '' THEN ' (' || NEW.procedimento || ')' ELSE '' END);

    INSERT INTO mp_notificacoes (titular_id, auth_id, titulo, descricao, hora_label, tipo, link)
    VALUES (NEW.titular_id, NEW.auth_id, 'Sua jornada cirúrgica começou', v_texto, v_agora,
            'cirurgia', '/medicina-preventiva/cirurgia');
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelada' AND OLD.status IS DISTINCT FROM 'cancelada' THEN
    INSERT INTO mp_notificacoes (titular_id, auth_id, titulo, descricao, hora_label, tipo, link)
    VALUES (NEW.titular_id, NEW.auth_id, 'Cirurgia cancelada',
            concat_ws(' · ', NULLIF(NEW.procedimento, ''), 'Fale com a clínica em caso de dúvida.'),
            v_agora, 'cirurgia', '/medicina-preventiva/cirurgia');
  ELSIF NEW.data_cirurgia IS NOT NULL AND NEW.data_cirurgia IS DISTINCT FROM OLD.data_cirurgia THEN
    v_quando := to_char(NEW.data_cirurgia AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY "às" HH24:MI');
    INSERT INTO mp_notificacoes (titular_id, auth_id, titulo, descricao, hora_label, tipo, link)
    VALUES (NEW.titular_id, NEW.auth_id,
            CASE WHEN OLD.data_cirurgia IS NULL THEN 'Sua cirurgia foi marcada' ELSE 'Sua cirurgia mudou de data' END,
            concat_ws(' · ', v_quando, NULLIF(NEW.hospital, ''), NULLIF(NEW.procedimento, '')),
            v_agora, 'cirurgia', '/medicina-preventiva/cirurgia');
  END IF;

  RETURN NEW;
END
$fn$;

-- 8. Texto com as variáveis da cirurgia --------------------------------------------------
CREATE OR REPLACE FUNCTION mp_cirurgia_preencher_texto(p_texto TEXT, p_cirurgia_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  c mp_cirurgias%ROWTYPE;
  v_paciente TEXT;
  v_clinica TEXT;
  v TEXT := COALESCE(p_texto, '');
BEGIN
  SELECT * INTO c FROM mp_cirurgias WHERE id = p_cirurgia_id;
  IF NOT FOUND THEN
    RETURN v;
  END IF;
  SELECT split_part(COALESCE(nome, ''), ' ', 1) INTO v_paciente FROM titulares WHERE id = c.titular_id;
  SELECT nome INTO v_clinica FROM parceiros WHERE id = c.parceiro_id;

  v := replace(v, '{paciente}', COALESCE(NULLIF(v_paciente, ''), 'Olá'));
  v := replace(v, '{clinica}', COALESCE(NULLIF(v_clinica, ''), 'clínica'));
  v := replace(v, '{procedimento}', COALESCE(NULLIF(c.procedimento, ''), 'cirurgia'));
  v := replace(v, '{cirurgiao}', COALESCE(NULLIF(c.cirurgiao, ''), 'a equipe médica'));
  v := replace(v, '{hospital}', COALESCE(NULLIF(c.hospital, ''), 'o hospital combinado com a equipe'));
  v := replace(v, '{data}', COALESCE(to_char(c.data_cirurgia AT TIME ZONE 'America/Sao_Paulo', 'DD/MM'), 'a definir'));
  v := replace(v, '{hora}', COALESCE(to_char(c.data_cirurgia AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI'), 'a definir'));
  v := replace(v, '{jejum}', COALESCE(NULLIF(c.orientacao_jejum, ''), 'siga a orientação de jejum passada pela equipe.'));
  RETURN v;
END
$fn$;

REVOKE ALL ON FUNCTION mp_cirurgia_preencher_texto(TEXT, UUID) FROM PUBLIC, anon, authenticated;

-- 9. Envio da régua (cron de hora em hora) ----------------------------------------------
-- Envia cada modelo uma vez por dia-base, quando chega o dia/hora (horário de Brasília).
-- Janela de 36h: se a data da cirurgia ou da alta for lançada atrasada, mensagens velhas não são
-- disparadas de uma vez.
CREATE OR REPLACE FUNCTION mp_gerar_regua_cirurgia(p_cirurgia_id UUID DEFAULT NULL)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_agora TIMESTAMP := now() AT TIME ZONE 'America/Sao_Paulo';
  v_criados INT := 0;
  v_msg_id UUID;
  r RECORD;
BEGIN
  -- Cirurgia com data já passada há mais de 12h e ainda "data marcada" passa para "realizada":
  -- assim os lembretes de pendências do pré-operatório param.
  UPDATE mp_cirurgias
     SET status = 'realizada'
   WHERE status = 'agendada'
     AND data_cirurgia IS NOT NULL
     AND data_cirurgia < now() - interval '12 hours'
     AND (p_cirurgia_id IS NULL OR id = p_cirurgia_id);

  FOR r IN
    SELECT
      c.id AS cirurgia_id, c.titular_id, c.auth_id, c.parceiro_id,
      m.id AS modelo_id, m.base, m.dias, m.titulo, m.texto, m.anexo_url, m.acao, m.link_url, m.perguntas,
      b.referencia
    FROM mp_cirurgias c
    JOIN mp_cirurgia_regua m ON m.parceiro_id = c.parceiro_id AND m.ativo
    CROSS JOIN LATERAL (
      SELECT (CASE WHEN m.base = 'alta' THEN c.data_alta ELSE c.data_cirurgia END
              AT TIME ZONE 'America/Sao_Paulo')::date AS referencia
    ) b
    WHERE c.status IN ('agendada', 'realizada', 'alta')
      AND (p_cirurgia_id IS NULL OR c.id = p_cirurgia_id)
      AND b.referencia IS NOT NULL
      AND (b.referencia + m.dias) + make_time(m.hora, 0, 0) <= v_agora
      AND (b.referencia + m.dias) + make_time(m.hora, 0, 0) > v_agora - interval '36 hours'
      -- Mensagem do pré-operatório não vai para quem já operou.
      AND NOT (m.base = 'cirurgia' AND m.dias < 0 AND c.status <> 'agendada')
      -- "Você já está em casa?" não vai para quem a equipe já marcou alta.
      AND NOT (m.acao = 'alta' AND c.status = 'alta')
      AND NOT EXISTS (
        SELECT 1 FROM mp_cirurgia_mensagens x
        WHERE x.cirurgia_id = c.id AND x.modelo_id = m.id AND x.referencia = b.referencia
      )
  LOOP
    INSERT INTO mp_cirurgia_mensagens (
      cirurgia_id, modelo_id, referencia, titular_id, auth_id, parceiro_id,
      base, dias, titulo, texto, anexo_url, acao, link_url, perguntas
    ) VALUES (
      r.cirurgia_id, r.modelo_id, r.referencia, r.titular_id, r.auth_id, r.parceiro_id,
      r.base, r.dias,
      mp_cirurgia_preencher_texto(r.titulo, r.cirurgia_id),
      mp_cirurgia_preencher_texto(r.texto, r.cirurgia_id),
      r.anexo_url, r.acao, r.link_url, r.perguntas
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_msg_id;

    IF v_msg_id IS NOT NULL THEN
      INSERT INTO mp_notificacoes (titular_id, auth_id, titulo, descricao, hora_label, tipo, link)
      VALUES (
        r.titular_id, r.auth_id,
        mp_cirurgia_preencher_texto(r.titulo, r.cirurgia_id),
        left(mp_cirurgia_preencher_texto(r.texto, r.cirurgia_id), 280),
        to_char(v_agora, 'DD/MM HH24:MI'),
        'cirurgia',
        '/medicina-preventiva/cirurgia'
      );
      v_criados := v_criados + 1;
    END IF;
  END LOOP;

  RETURN v_criados;
END
$fn$;

REVOKE ALL ON FUNCTION mp_gerar_regua_cirurgia(UUID) FROM PUBLIC, anon, authenticated;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mp_regua_cirurgia') THEN
      PERFORM cron.unschedule('mp_regua_cirurgia');
    END IF;
    PERFORM cron.schedule('mp_regua_cirurgia', '2 * * * *', 'SELECT mp_gerar_regua_cirurgia()');
  ELSE
    RAISE NOTICE 'pg_cron indisponível: a régua de cirurgia não será enviada automaticamente.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Não foi possível agendar o cron da régua de cirurgia (%).', SQLERRM;
END
$cron$;

-- 10. Paciente responde uma mensagem -------------------------------------------------------
-- p_resposta: 'li' (Li e entendi), 'impresso' (Quero impresso), 'em_casa' / 'hospital' (alta),
--             'respondido' (pesquisa, com p_respostas = {"id_da_pergunta": "sim" | "nao" | 0-10 | "texto"}).
-- Devolve true quando alguma resposta da pesquisa acendeu alerta (o app orienta o paciente).
CREATE OR REPLACE FUNCTION mp_responder_mensagem_cirurgia(
  p_mensagem_id UUID,
  p_resposta TEXT,
  p_respostas JSONB DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  m mp_cirurgia_mensagens%ROWTYPE;
  v_equipe BOOLEAN := mp_parceiro_do_usuario() IS NOT NULL;
  v_nome TEXT;
  v_alerta BOOLEAN := false;
  v_alertas TEXT[] := ARRAY[]::TEXT[];
  v_limpas JSONB := '{}'::jsonb;
  v_valor JSONB;
  v_txt TEXT;
  v_nota NUMERIC;
  p JSONB;
BEGIN
  SELECT * INTO m FROM mp_cirurgia_mensagens WHERE id = p_mensagem_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mensagem não encontrada';
  END IF;

  IF NOT COALESCE(m.titular_id IN (SELECT mi_user_titular_ids()) OR mp_parceiro_pode_acessar(m.titular_id), false) THEN
    RAISE EXCEPTION 'Sem permissão';
  END IF;

  SELECT nome INTO v_nome FROM titulares WHERE id = m.titular_id;
  v_nome := COALESCE(v_nome, 'Paciente');

  -- "Quero impresso" pode vir depois do "Li e entendi".
  IF p_resposta = 'impresso' THEN
    IF m.acao <> 'impresso' THEN
      RAISE EXCEPTION 'Resposta inválida';
    END IF;
    IF m.pediu_impresso THEN
      RETURN false;
    END IF;
    UPDATE mp_cirurgia_mensagens
       SET pediu_impresso = true,
           resposta = COALESCE(resposta, 'impresso'),
           respondida_em = COALESCE(respondida_em, now()),
           respondida_por = COALESCE(respondida_por, auth.uid())
     WHERE id = m.id;
    IF NOT v_equipe THEN
      INSERT INTO parceiro_notificacoes (parceiro_id, titular_id, tipo, titulo, descricao, link, referencia_id)
      VALUES (m.parceiro_id, m.titular_id, 'cirurgia', v_nome || ' pediu as orientações impressas',
              m.titulo, '/admin-parceiro/cirurgias', m.cirurgia_id);
    END IF;
    RETURN false;
  END IF;

  -- Demais respostas valem uma vez.
  IF m.respondida_em IS NOT NULL THEN
    RETURN m.alerta;
  END IF;

  IF m.acao = 'alta' THEN
    IF p_resposta NOT IN ('em_casa', 'hospital') THEN
      RAISE EXCEPTION 'Resposta inválida';
    END IF;
    IF p_resposta = 'em_casa' THEN
      UPDATE mp_cirurgias
         SET status = 'alta', data_alta = COALESCE(data_alta, now())
       WHERE id = m.cirurgia_id AND status IN ('agendada', 'realizada');
    END IF;
  ELSIF m.acao = 'pesquisa' THEN
    IF p_resposta <> 'respondido' OR p_respostas IS NULL OR jsonb_typeof(p_respostas) <> 'object' THEN
      RAISE EXCEPTION 'Resposta inválida';
    END IF;
    FOR p IN SELECT * FROM jsonb_array_elements(m.perguntas) LOOP
      v_valor := p_respostas -> (p->>'id');
      IF p->>'tipo' = 'sim_nao' THEN
        v_txt := v_valor #>> '{}';
        IF v_txt IS NULL OR v_txt NOT IN ('sim', 'nao') THEN
          RAISE EXCEPTION 'Responda: %', p->>'texto';
        END IF;
        v_limpas := v_limpas || jsonb_build_object(p->>'id', v_txt);
        IF p->>'alerta_se' = v_txt THEN
          v_alerta := true;
          v_alertas := v_alertas || (p->>'texto' || ' ' || CASE WHEN v_txt = 'sim' THEN 'Sim' ELSE 'Não' END);
        END IF;
      ELSIF p->>'tipo' = 'nota' THEN
        BEGIN
          v_nota := (v_valor #>> '{}')::numeric;
        EXCEPTION WHEN OTHERS THEN
          v_nota := NULL;
        END;
        IF v_nota IS NULL OR v_nota < 0 OR v_nota > 10 THEN
          RAISE EXCEPTION 'Dê uma nota de 0 a 10: %', p->>'texto';
        END IF;
        v_limpas := v_limpas || jsonb_build_object(p->>'id', round(v_nota));
      ELSE
        v_txt := left(btrim(COALESCE(v_valor #>> '{}', '')), 1000);
        IF v_txt <> '' THEN
          v_limpas := v_limpas || jsonb_build_object(p->>'id', v_txt);
        END IF;
      END IF;
    END LOOP;
  ELSIF p_resposta <> 'li' THEN
    RAISE EXCEPTION 'Resposta inválida';
  END IF;

  UPDATE mp_cirurgia_mensagens
     SET resposta = p_resposta,
         respostas = CASE WHEN m.acao = 'pesquisa' THEN v_limpas ELSE NULL END,
         respondida_em = now(),
         respondida_por = auth.uid(),
         alerta = v_alerta
   WHERE id = m.id;

  IF NOT v_equipe THEN
    IF v_alerta THEN
      INSERT INTO parceiro_notificacoes (parceiro_id, titular_id, tipo, titulo, descricao, link, referencia_id, urgente)
      VALUES (m.parceiro_id, m.titular_id, 'cirurgia', 'ATENÇÃO: ' || v_nome || ' — ' || m.titulo,
              array_to_string(v_alertas, ' · '), '/admin-parceiro/cirurgias', m.cirurgia_id, true);
    ELSIF m.acao = 'pesquisa' THEN
      INSERT INTO parceiro_notificacoes (parceiro_id, titular_id, tipo, titulo, descricao, link, referencia_id)
      VALUES (m.parceiro_id, m.titular_id, 'cirurgia', v_nome || ' respondeu: ' || m.titulo,
              'Sem respostas de atenção.', '/admin-parceiro/cirurgias', m.cirurgia_id);
    ELSIF m.acao = 'alta' THEN
      INSERT INTO parceiro_notificacoes (parceiro_id, titular_id, tipo, titulo, descricao, link, referencia_id)
      VALUES (m.parceiro_id, m.titular_id, 'cirurgia',
              v_nome || CASE WHEN p_resposta = 'em_casa' THEN ' já está em casa' ELSE ' ainda está no hospital' END,
              CASE WHEN p_resposta = 'em_casa' THEN 'A cirurgia foi marcada como alta hospitalar.' ELSE '' END,
              '/admin-parceiro/cirurgias', m.cirurgia_id);
    END IF;
  END IF;

  RETURN v_alerta;
END
$fn$;

REVOKE ALL ON FUNCTION mp_responder_mensagem_cirurgia(UUID, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mp_responder_mensagem_cirurgia(UUID, TEXT, JSONB) TO authenticated;
