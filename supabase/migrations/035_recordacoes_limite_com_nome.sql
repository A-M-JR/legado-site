-- 035: o app grava a recordação como "mensagem\n\n– nome". O limite de 2000 da 032 contava o nome
-- junto, então uma mensagem de 2000 caracteres (permitida pela tela) era recusada.
-- Novo limite: 2000 da mensagem + 4 do separador + até 100 do nome + folga = 2110.
-- Não altera nenhum dado.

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
  IF length(NEW.mensagem) > 2110 THEN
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

  IF (SELECT count(*) FROM recordacoes
      WHERE COALESCE(dependente_id, id_dependente) = NEW.dependente_id
        AND created_at > now() - interval '10 minutes') >= 20 THEN
    RAISE EXCEPTION 'Muitas recordações em pouco tempo. Tente de novo mais tarde';
  END IF;

  RETURN NEW;
END;
$$;
