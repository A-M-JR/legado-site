-- 030: "Feito" da rotina vale só para o dia.
--
-- Antes, mp_rotina.feito era um sim/não sem data: o paciente marcava "Remédio 08:00" na segunda
-- e o item continuava feito para sempre (o Início mostrava "0 pendentes" nos dias seguintes).
-- Agora o app grava também o dia (horário de Brasília) e só considera feito se for hoje.
--
-- O app funciona com ou sem esta coluna (sem ela, continua o comportamento antigo).

ALTER TABLE public.mp_rotina ADD COLUMN IF NOT EXISTS feito_em DATE;

-- Itens já marcados contam como feitos hoje, para ninguém ver tudo desmarcado de repente no deploy.
UPDATE public.mp_rotina
   SET feito_em = (now() AT TIME ZONE 'America/Sao_Paulo')::date
 WHERE feito = true AND feito_em IS NULL;
