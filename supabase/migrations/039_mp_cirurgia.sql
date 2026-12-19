-- 039 — Medicina Preventiva: jornada cirúrgica (etapa 1 da demanda da GastroClínica).
-- Depende de: 009, 010, 011, 014, 029. Não apaga nem altera dados existentes.
--
-- O que entra:
--   1. mp_cirurgias: a cirurgia indicada para o paciente (cadastrada pela equipe da clínica).
--   2. mp_cirurgia_etapas: pendências do pré-operatório (guia, avaliação cardiológica,
--      avaliação anestésica, exames…) que o paciente responde por botão.
--   3. Ao cadastrar a cirurgia: etapas padrão + mensagem de boas-vindas no app do paciente.
--   4. Resposta do paciente (RPC mp_responder_etapa_cirurgia) avisa a clínica.
--   5. Lembrete diário das pendências em aberto (pg_cron), a partir do dia seguinte ao cadastro.
--
-- Paciente/família: só leem a cirurgia e as etapas; respondem apenas pela RPC.
-- Equipe da clínica (parceiro_admin/parceiro_operador): lê e altera tudo dos seus pacientes.

-- 0. Notificações aceitam o tipo 'cirurgia' -------------------------------------
DO $tipos$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT con.conname, rel.relname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname IN ('mp_notificacoes', 'parceiro_notificacoes')
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', c.relname, c.conname);
  END LOOP;
END
$tipos$;

ALTER TABLE mp_notificacoes
  ADD CONSTRAINT mp_notificacoes_tipo_check
  CHECK (tipo IN ('consulta', 'exame', 'sintoma', 'receita', 'rotina', 'sistema', 'cirurgia'));

ALTER TABLE parceiro_notificacoes
  ADD CONSTRAINT parceiro_notificacoes_tipo_check
  CHECK (tipo IN ('sintoma', 'consulta', 'exame', 'sistema', 'cirurgia'));

-- 1. Configuração da clínica -------------------------------------------------
ALTER TABLE mp_parceiro_config
  ADD COLUMN IF NOT EXISTS cirurgia_boas_vindas TEXT NOT NULL DEFAULT
    'Olá {paciente}! A partir de agora a equipe da {clinica} acompanha você até a sua cirurgia{procedimento}. Aqui no app você recebe um lembrete de cada etapa e responde com um toque em que pé ela está.';

-- 2. Cirurgia ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mp_cirurgias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  titular_id UUID NOT NULL REFERENCES titulares(id) ON DELETE CASCADE,
  auth_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  parceiro_id UUID NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
  unidade_id UUID REFERENCES mp_unidades(id) ON DELETE SET NULL,
  procedimento TEXT NOT NULL DEFAULT '',
  cirurgiao TEXT NOT NULL DEFAULT '',
  hospital TEXT NOT NULL DEFAULT '',
  -- Fica vazia até a guia ser liberada e o hospital marcar a data.
  data_cirurgia TIMESTAMPTZ,
  -- Ex.: "Comer até as 22h da véspera; depois, só água até 2h antes".
  orientacao_jejum TEXT NOT NULL DEFAULT '',
  observacoes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'indicada'
    CHECK (status IN ('indicada', 'agendada', 'realizada', 'alta', 'concluida', 'cancelada')),
  data_alta TIMESTAMPTZ,
  criado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_cirurgias_titular ON mp_cirurgias(titular_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mp_cirurgias_parceiro ON mp_cirurgias(parceiro_id, status);

DROP TRIGGER IF EXISTS trg_mp_cirurgias_touch ON mp_cirurgias;
CREATE TRIGGER trg_mp_cirurgias_touch
  BEFORE UPDATE ON mp_cirurgias
  FOR EACH ROW EXECUTE FUNCTION mp_touch_updated_at();

-- 3. Etapas (pendências respondidas por botão) --------------------------------
-- opcoes: [{"id": "liberado", "label": "Liberado", "concluida": true}, ...]
-- A etapa fica concluída quando a resposta escolhida tem concluida = true.
CREATE TABLE IF NOT EXISTS mp_cirurgia_etapas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cirurgia_id UUID NOT NULL REFERENCES mp_cirurgias(id) ON DELETE CASCADE,
  titular_id UUID NOT NULL REFERENCES titulares(id) ON DELETE CASCADE,
  parceiro_id UUID NOT NULL REFERENCES parceiros(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'outro'
    CHECK (tipo IN ('guia', 'avaliacao_cardiologica', 'avaliacao_anestesica', 'exames', 'outro')),
  titulo TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  opcoes JSONB NOT NULL DEFAULT '[]'::jsonb,
  resposta TEXT,
  resposta_label TEXT,
  respondido_em TIMESTAMPTZ,
  respondido_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  concluida BOOLEAN NOT NULL DEFAULT false,
  -- Primeiro lembrete: dia seguinte ao cadastro (pedido da clínica). Depois, a cada N dias.
  lembrar_a_partir DATE NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1),
  relembrar_dias INT NOT NULL DEFAULT 2 CHECK (relembrar_dias BETWEEN 1 AND 30),
  ultimo_lembrete_em TIMESTAMPTZ,
  ordem INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_cirurgia_etapas_cirurgia ON mp_cirurgia_etapas(cirurgia_id, ordem);
CREATE INDEX IF NOT EXISTS idx_mp_cirurgia_etapas_pendentes
  ON mp_cirurgia_etapas(parceiro_id, lembrar_a_partir) WHERE NOT concluida;

-- 4. RLS ---------------------------------------------------------------------
ALTER TABLE mp_cirurgias ENABLE ROW LEVEL SECURITY;
ALTER TABLE mp_cirurgia_etapas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mp_cirurgias_select ON mp_cirurgias;
DROP POLICY IF EXISTS mp_cirurgias_insert ON mp_cirurgias;
DROP POLICY IF EXISTS mp_cirurgias_update ON mp_cirurgias;
DROP POLICY IF EXISTS mp_cirurgias_delete ON mp_cirurgias;

CREATE POLICY mp_cirurgias_select ON mp_cirurgias
  FOR SELECT USING (mp_can_access(titular_id, auth_id));
CREATE POLICY mp_cirurgias_insert ON mp_cirurgias
  FOR INSERT WITH CHECK (
    parceiro_id = mp_parceiro_do_usuario() AND mp_parceiro_pode_acessar(titular_id)
  );
CREATE POLICY mp_cirurgias_update ON mp_cirurgias
  FOR UPDATE USING (mp_parceiro_pode_acessar(titular_id))
  WITH CHECK (parceiro_id = mp_parceiro_do_usuario() AND mp_parceiro_pode_acessar(titular_id));
CREATE POLICY mp_cirurgias_delete ON mp_cirurgias
  FOR DELETE USING (mp_parceiro_pode_acessar(titular_id));

DROP POLICY IF EXISTS mp_cirurgia_etapas_select ON mp_cirurgia_etapas;
DROP POLICY IF EXISTS mp_cirurgia_etapas_insert ON mp_cirurgia_etapas;
DROP POLICY IF EXISTS mp_cirurgia_etapas_update ON mp_cirurgia_etapas;
DROP POLICY IF EXISTS mp_cirurgia_etapas_delete ON mp_cirurgia_etapas;

CREATE POLICY mp_cirurgia_etapas_select ON mp_cirurgia_etapas
  FOR SELECT USING (titular_id IN (SELECT mi_user_titular_ids()) OR mp_parceiro_pode_acessar(titular_id));
CREATE POLICY mp_cirurgia_etapas_insert ON mp_cirurgia_etapas
  FOR INSERT WITH CHECK (
    parceiro_id = mp_parceiro_do_usuario() AND mp_parceiro_pode_acessar(titular_id)
  );
CREATE POLICY mp_cirurgia_etapas_update ON mp_cirurgia_etapas
  FOR UPDATE USING (mp_parceiro_pode_acessar(titular_id))
  WITH CHECK (parceiro_id = mp_parceiro_do_usuario() AND mp_parceiro_pode_acessar(titular_id));
CREATE POLICY mp_cirurgia_etapas_delete ON mp_cirurgia_etapas
  FOR DELETE USING (mp_parceiro_pode_acessar(titular_id));

-- 5. Etapas padrão -----------------------------------------------------------
CREATE OR REPLACE FUNCTION mp_cirurgia_criar_etapas_padrao(p_cirurgia_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  c mp_cirurgias%ROWTYPE;
BEGIN
  SELECT * INTO c FROM mp_cirurgias WHERE id = p_cirurgia_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO mp_cirurgia_etapas (cirurgia_id, titular_id, parceiro_id, tipo, titulo, descricao, opcoes, ordem)
  VALUES
    (c.id, c.titular_id, c.parceiro_id, 'guia',
     'Guia da cirurgia',
     'A guia precisa ser enviada ao convênio para análise e liberação.',
     '[{"id":"nao_fiz","label":"Ainda não fiz","concluida":false},
       {"id":"encaminhei","label":"Encaminhei","concluida":false},
       {"id":"aguardando","label":"Aguardando liberação","concluida":false},
       {"id":"liberado","label":"Liberado","concluida":true}]'::jsonb,
     1),
    (c.id, c.titular_id, c.parceiro_id, 'avaliacao_cardiologica',
     'Avaliação cardiológica',
     'Consulta com o cardiologista antes da cirurgia.',
     '[{"id":"nao_agendei","label":"Ainda não agendei","concluida":false},
       {"id":"agendei","label":"Já agendei","concluida":false},
       {"id":"realizei","label":"Já fiz","concluida":true}]'::jsonb,
     2),
    (c.id, c.titular_id, c.parceiro_id, 'avaliacao_anestesica',
     'Avaliação anestésica',
     'Você mesmo agenda a consulta com o anestesista.',
     '[{"id":"nao_agendei","label":"Ainda não agendei","concluida":false},
       {"id":"agendei","label":"Já agendei","concluida":false},
       {"id":"realizei","label":"Já fiz","concluida":true}]'::jsonb,
     3),
    (c.id, c.titular_id, c.parceiro_id, 'exames',
     'Exames pré-operatórios',
     'Faça os exames pedidos e informe em que clínica/laboratório fez, na tela Exames.',
     '[{"id":"nao_fiz","label":"Ainda não fiz","concluida":false},
       {"id":"agendei","label":"Já agendei","concluida":false},
       {"id":"realizei","label":"Já fiz","concluida":true}]'::jsonb,
     4);
END
$fn$;

REVOKE ALL ON FUNCTION mp_cirurgia_criar_etapas_padrao(UUID) FROM PUBLIC, anon, authenticated;

-- 6. Ao cadastrar / alterar a cirurgia -----------------------------------------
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

  -- UPDATE: avisa o paciente quando a data é marcada/alterada ou a cirurgia é cancelada.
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

DROP TRIGGER IF EXISTS trg_mp_cirurgia_apos_salvar ON mp_cirurgias;
CREATE TRIGGER trg_mp_cirurgia_apos_salvar
  AFTER INSERT OR UPDATE ON mp_cirurgias
  FOR EACH ROW EXECUTE FUNCTION mp_cirurgia_apos_salvar();

-- 7. Paciente responde uma etapa --------------------------------------------------
CREATE OR REPLACE FUNCTION mp_responder_etapa_cirurgia(p_etapa_id UUID, p_resposta TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  e mp_cirurgia_etapas%ROWTYPE;
  v_opcao JSONB;
  v_nome TEXT;
BEGIN
  SELECT * INTO e FROM mp_cirurgia_etapas WHERE id = p_etapa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Etapa não encontrada';
  END IF;

  IF NOT COALESCE(e.titular_id IN (SELECT mi_user_titular_ids()) OR mp_parceiro_pode_acessar(e.titular_id), false) THEN
    RAISE EXCEPTION 'Sem permissão';
  END IF;

  SELECT o INTO v_opcao
  FROM jsonb_array_elements(e.opcoes) AS o
  WHERE o->>'id' = p_resposta
  LIMIT 1;

  IF v_opcao IS NULL THEN
    RAISE EXCEPTION 'Resposta inválida';
  END IF;

  IF e.resposta IS NOT DISTINCT FROM p_resposta THEN
    RETURN;
  END IF;

  UPDATE mp_cirurgia_etapas
     SET resposta = p_resposta,
         resposta_label = v_opcao->>'label',
         concluida = COALESCE((v_opcao->>'concluida')::boolean, false),
         respondido_em = now(),
         respondido_por = auth.uid()
   WHERE id = e.id;

  -- Resposta da própria equipe não precisa avisar a equipe.
  IF mp_parceiro_do_usuario() IS NULL THEN
    SELECT nome INTO v_nome FROM titulares WHERE id = e.titular_id;
    INSERT INTO parceiro_notificacoes (parceiro_id, titular_id, tipo, titulo, descricao, link, referencia_id)
    VALUES (
      e.parceiro_id,
      e.titular_id,
      'cirurgia',
      COALESCE(v_nome, 'Paciente') || ' atualizou: ' || e.titulo,
      v_opcao->>'label',
      '/admin-parceiro/cirurgias',
      e.cirurgia_id
    );
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION mp_responder_etapa_cirurgia(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION mp_responder_etapa_cirurgia(UUID, TEXT) TO authenticated;

-- 8. Lembrete das pendências --------------------------------------------------------
-- Roda de hora em hora; cada clínica recebe na hora configurada em Lembretes (lembrete_hora).
-- Uma notificação por cirurgia, listando o que ainda está em aberto.
CREATE OR REPLACE FUNCTION mp_gerar_lembretes_cirurgia(
  p_parceiro_id UUID DEFAULT NULL,
  p_ignorar_hora BOOLEAN DEFAULT false
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_agora TIMESTAMP := now() AT TIME ZONE 'America/Sao_Paulo';
  v_hoje DATE := v_agora::date;
  v_hora INT := date_part('hour', v_agora);
  v_criados INT := 0;
  r RECORD;
BEGIN
  FOR r IN
    SELECT
      c.id AS cirurgia_id,
      c.titular_id,
      c.auth_id,
      array_agg(e.id ORDER BY e.ordem) AS etapas,
      string_agg(e.titulo, ', ' ORDER BY e.ordem) AS titulos,
      count(*) AS qtd
    FROM mp_cirurgias c
    JOIN mp_parceiro_config cfg ON cfg.parceiro_id = c.parceiro_id
    JOIN mp_cirurgia_etapas e ON e.cirurgia_id = c.id
    WHERE c.status IN ('indicada', 'agendada')
      AND (p_parceiro_id IS NULL OR c.parceiro_id = p_parceiro_id)
      AND (p_ignorar_hora OR date_part('hour', cfg.lembrete_hora) = v_hora)
      AND NOT e.concluida
      AND e.lembrar_a_partir <= v_hoje
      AND (
        e.ultimo_lembrete_em IS NULL
        OR (e.ultimo_lembrete_em AT TIME ZONE 'America/Sao_Paulo')::date <= v_hoje - e.relembrar_dias
      )
    GROUP BY c.id, c.titular_id, c.auth_id
  LOOP
    INSERT INTO mp_notificacoes (titular_id, auth_id, titulo, descricao, hora_label, tipo, link)
    VALUES (
      r.titular_id,
      r.auth_id,
      CASE WHEN r.qtd = 1 THEN 'Falta 1 etapa para a sua cirurgia'
           ELSE format('Faltam %s etapas para a sua cirurgia', r.qtd) END,
      r.titulos || '. Toque para responder em que pé está.',
      to_char(v_agora, 'DD/MM HH24:MI'),
      'cirurgia',
      '/medicina-preventiva/cirurgia'
    );

    UPDATE mp_cirurgia_etapas SET ultimo_lembrete_em = now() WHERE id = ANY (r.etapas);
    v_criados := v_criados + 1;
  END LOOP;

  RETURN v_criados;
END
$fn$;

REVOKE ALL ON FUNCTION mp_gerar_lembretes_cirurgia(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;

DO $cron$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'mp_lembretes_cirurgia') THEN
      PERFORM cron.unschedule('mp_lembretes_cirurgia');
    END IF;
    PERFORM cron.schedule(
      'mp_lembretes_cirurgia',
      '7 * * * *',
      'SELECT mp_gerar_lembretes_cirurgia()'
    );
  ELSE
    RAISE NOTICE 'pg_cron indisponível: os lembretes de cirurgia não serão gerados automaticamente.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Não foi possível agendar o cron de cirurgia (%).', SQLERRM;
END
$cron$;
