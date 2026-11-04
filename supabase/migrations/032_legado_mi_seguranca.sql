-- 032: Legado e Melhor Idade. Não apaga nem altera dados existentes.
--
-- 1. Recordações deixadas para um titular falecido não apareciam na lista (a regra só olhava
--    dependentes) e a funerária parceira não via. Passa a usar pode_gerenciar_homenageado (026).
-- 2. Recordação pública: o banco valida tamanho, homenageado, link da mídia e quantidade.
--    Vale só para recordações novas; o app atual continua funcionando igual.
-- 3. Histórias "Apenas para mim (privado)" só aparecem para quem escreveu.
-- 4. mi_cuidados ganha feito_em (o "feito" passa a valer só para o dia, como mp_rotina no 030).

-- 1. Quem vê e apaga recordações.
DROP POLICY IF EXISTS recordacoes_select ON public.recordacoes;
CREATE POLICY recordacoes_select ON public.recordacoes
  FOR SELECT TO authenticated
  USING (public.pode_gerenciar_homenageado(COALESCE(dependente_id, id_dependente)));

DROP POLICY IF EXISTS recordacoes_delete ON public.recordacoes;
CREATE POLICY recordacoes_delete ON public.recordacoes
  FOR DELETE TO authenticated
  USING (public.pode_gerenciar_homenageado(COALESCE(dependente_id, id_dependente)));

-- 2. Validação das recordações novas.
CREATE OR REPLACE FUNCTION public.recordacoes_valida_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF public.is_admin_master() THEN
    RETURN NEW;
  END IF;

  NEW.mensagem := btrim(COALESCE(NEW.mensagem, ''));
  IF NEW.mensagem = '' THEN
    RAISE EXCEPTION 'Escreva uma mensagem';
  END IF;
  IF length(NEW.mensagem) > 2000 THEN
    RAISE EXCEPTION 'Mensagem muito longa (máximo 2000 caracteres)';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM dependentes WHERE id = NEW.dependente_id)
     AND NOT EXISTS (SELECT 1 FROM titulares WHERE id = NEW.dependente_id) THEN
    RAISE EXCEPTION 'Homenageado não encontrado';
  END IF;

  IF NEW.imagem_url IS NOT NULL AND (
       length(NEW.imagem_url) > 1000
    OR NEW.imagem_url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/(recordacoes|imagens)/'
  ) THEN
    RAISE EXCEPTION 'Arquivo inválido';
  END IF;

  -- Contra robô/spam: até 20 recordações a cada 10 minutos para o mesmo homenageado.
  IF (SELECT count(*) FROM recordacoes
      WHERE COALESCE(dependente_id, id_dependente) = NEW.dependente_id
        AND created_at > now() - interval '10 minutes') >= 20 THEN
    RAISE EXCEPTION 'Muitas recordações em pouco tempo. Tente de novo mais tarde';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_recordacoes_valida_insert ON public.recordacoes;
CREATE TRIGGER trg_recordacoes_valida_insert
  BEFORE INSERT ON public.recordacoes
  FOR EACH ROW EXECUTE FUNCTION public.recordacoes_valida_insert();

-- 3. Histórias privadas.
DROP POLICY IF EXISTS mi_historias_select ON public.mi_historias;
CREATE POLICY mi_historias_select ON public.mi_historias
  FOR SELECT
  USING (
    mi_can_access(titular_id, auth_id)
    AND (COALESCE(privado, false) = false OR auth_id = auth.uid() OR public.is_admin_master())
  );

-- 4. Cuidado feito por dia.
ALTER TABLE public.mi_cuidados ADD COLUMN IF NOT EXISTS feito_em DATE;

UPDATE public.mi_cuidados
   SET feito_em = (now() AT TIME ZONE 'America/Sao_Paulo')::date
 WHERE feito = true AND feito_em IS NULL;
