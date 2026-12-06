-- ============================================================================
-- MARKCARRO - 03 REVERTER (so use se algo der errado depois da etapa 03)
-- Volta regras de acesso, funcoes e gatilhos ao estado de ANTES da etapa 03
-- (copia guardada em migracao_01_backup). Tudo ou nada.
-- NAO apaga dados: veiculos, designacoes, espelhos de cooperativa, enderecos e as colunas
-- novas continuam la, sem uso (tabelas novas ficam sem acesso).
-- ============================================================================
DO $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.migracao_01_backup WHERE tipo = 'funcao03') THEN
    RAISE EXCEPTION 'Nao ha copia da etapa 03: nada a reverter.';
  END IF;

  FOR r IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'mc3 %' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  DROP TRIGGER IF EXISTS mc3_mapa_solicitacao ON public.solicitacoes;
  DROP TRIGGER IF EXISTS mc3_validar_condutor ON public.solicitacoes;
  DROP TRIGGER IF EXISTS mc3_sincronizar_veiculo ON public.profiles;
  DROP TRIGGER IF EXISTS mc3_propagar_veiculo ON public.veiculos;

  FOR r IN SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'funcao03' LOOP
    EXECUTE r.definicao;
  END LOOP;

  FOR r IN SELECT nome, definicao FROM public.migracao_01_backup WHERE tipo = 'policy03' LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = split_part(r.nome, '|', 1) AND policyname = split_part(r.nome, '|', 2)) THEN
      EXECUTE r.definicao;
    END IF;
  END LOOP;

  DROP FUNCTION IF EXISTS public.compartilhar_cooperativa(integer, integer[]);
  DROP FUNCTION IF EXISTS public.listar_cooperativas_compartilhamento();
  DROP FUNCTION IF EXISTS public.salvar_veiculo(integer, jsonb);
  DROP FUNCTION IF EXISTS public.mover_veiculos(integer[], integer);
  DROP FUNCTION IF EXISTS public.designar_condutor(uuid, integer, date, date, integer);
  DROP FUNCTION IF EXISTS public.cancelar_designacao(integer);
  DROP FUNCTION IF EXISTS public.listar_designacoes();
  DROP FUNCTION IF EXISTS public.listar_frota_gestao();
  DROP FUNCTION IF EXISTS public.hoje_br();
  DROP FUNCTION IF EXISTS public.listar_secretarias_destino();
  DROP FUNCTION IF EXISTS public.frota_base_km();
END $$;

SELECT tablename AS tabela, count(*) AS regras_de_acesso FROM pg_policies WHERE schemaname = 'public' GROUP BY 1 ORDER BY 1;
