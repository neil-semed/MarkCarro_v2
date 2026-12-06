-- ============================================================================
-- MARKCARRO - 02 REVERTER (so use se algo der errado depois da etapa 02)
-- Volta as regras de acesso, as funcoes e as travas de nome unico para o estado de
-- ANTES da etapa 02 (copia guardada em migracao_01_backup). Tudo ou nada.
-- NAO apaga dados: as colunas/tabelas novas (agenda_combinada, tipos_veiculo,
-- secretaria_ativa_id, secretaria_relatorios) continuam la, sem uso.
-- ATENCAO: so funciona se ainda houver UMA secretaria com dados (senao nomes repetidos
-- entre secretarias impedem voltar a trava de nome unico; nesse caso nada e alterado).
-- ============================================================================
DO $$
DECLARE r record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.migracao_01_backup WHERE tipo = 'funcao02') THEN
    RAISE EXCEPTION 'Nao ha copia da etapa 02: nada a reverter.';
  END IF;

  FOR r IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public' AND policyname LIKE 'mc2 %' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  FOR r IN SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'funcao02' LOOP
    EXECUTE r.definicao;
  END LOOP;

  FOR r IN SELECT nome, definicao FROM public.migracao_01_backup WHERE tipo = 'policy02' LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                   AND tablename = split_part(r.nome, '|', 1) AND policyname = split_part(r.nome, '|', 2)) THEN
      EXECUTE r.definicao;
    END IF;
  END LOOP;

  ALTER TABLE public.unidades DROP CONSTRAINT IF EXISTS unidades_secretaria_nome_key;
  ALTER TABLE public.cooperativas DROP CONSTRAINT IF EXISTS cooperativas_secretaria_nome_key;
  ALTER TABLE public.locais DROP CONSTRAINT IF EXISTS locais_secretaria_nome_key;
  DROP INDEX IF EXISTS public.idx_tabelas_apoio_unidade_setor;
  FOR r IN SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'indice02' LOOP
    EXECUTE r.definicao;
  END LOOP;

  DROP FUNCTION IF EXISTS public.minha_secretaria_info();
  DROP FUNCTION IF EXISTS public.listar_secretarias_resumo();
  DROP FUNCTION IF EXISTS public.trocar_secretaria_ativa(integer);
  DROP FUNCTION IF EXISTS public.salvar_secretaria(integer, jsonb, integer[], integer);
END $$;

SELECT tablename AS tabela, count(*) AS regras_de_acesso FROM pg_policies WHERE schemaname = 'public' GROUP BY 1 ORDER BY 1;
