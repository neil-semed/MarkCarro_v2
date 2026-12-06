-- ============================================================================
-- MARKCARRO - 04 REVERTER (so use se algo der errado depois da etapa 04)
-- Volta o cadastro e a criacao de contas ao funcionamento de ANTES da etapa 04
-- (copia guardada em migracao_01_backup). Tudo ou nada.
-- NAO apaga dados: as colunas novas ficam sem uso. Quem estava "pendente" ou "recusado"
-- continua sem acesso (ativo = false) ate um Admin reativar em Gerenciar Usuarios.
-- ============================================================================
DO $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.migracao_01_backup WHERE tipo = 'funcao04') THEN
    RAISE EXCEPTION 'Nao ha copia da etapa 04: nada a reverter.';
  END IF;
  DROP TRIGGER IF EXISTS mc4_situacao_conta ON public.profiles;
  DROP FUNCTION IF EXISTS public.mc4_situacao_conta();
  FOR r IN SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'funcao04' LOOP
    EXECUTE r.definicao;
  END LOOP;
  DROP FUNCTION IF EXISTS public.listar_secretarias_publicas();
  DROP FUNCTION IF EXISTS public.minha_situacao_conta();
  DROP FUNCTION IF EXISTS public.listar_cadastros_pendentes();
  DROP FUNCTION IF EXISTS public.contar_cadastros_pendentes();
  DROP FUNCTION IF EXISTS public.decidir_cadastro(uuid, text);
  DELETE FROM public.migracao_01_backup WHERE tipo IN ('funcao04', 'contagem04');
END $$;
SELECT 'REVERTIDO' AS resultado;
