-- MARKCARRO - 05 REVERTER: volta a regra de protecao do gatilho ao estado de antes da etapa 05.
-- As 2 colunas ficam (sem uso, sem apagar dado).
DO $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.migracao_01_backup WHERE tipo = 'funcao05') THEN
    RAISE EXCEPTION 'Nao ha copia da etapa 05: nada a reverter.';
  END IF;
  FOR r IN SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'funcao05' LOOP
    EXECUTE r.definicao;
  END LOOP;
  DELETE FROM public.migracao_01_backup WHERE tipo IN ('funcao05', 'contagem05');
END $$;
SELECT 'REVERTIDO' AS resultado;
