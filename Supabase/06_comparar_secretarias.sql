-- ============================================================================
-- MARKCARRO - 06: COMPARAR SECRETARIAS (ETAPA 6)
-- ANTES: etapas 01 a 05 ja aplicadas.
-- COMO: Supabase > SQL Editor > New query > cole TUDO > Run. Uma unica vez.
-- So cria 2 funcoes de leitura (nao cria tabela, nao altera nem apaga dado).
-- Devolve SOMENTE numeros somados por secretaria (nunca viagens, pessoas,
-- unidades ou destinos) e so das secretarias liberadas pelo superadmin.
-- Resultado: "CONFERENCIA OK".
-- ============================================================================
DO $$
BEGIN
  IF to_regclass('public.secretaria_relatorios') IS NULL THEN
    RAISE EXCEPTION 'Rode primeiro as etapas anteriores. Nada foi alterado.';
  END IF;
END $$;

-- A pessoa pode comparar? (Admin cuja secretaria tem liberacao, ou superadmin)
CREATE OR REPLACE FUNCTION public.tenho_comparacao_secretarias() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT public.is_admin() AND public.minha_secretaria() IS NOT NULL AND (
    public.is_superadmin()
    OR EXISTS (SELECT 1 FROM public.secretaria_relatorios r
               JOIN public.secretarias s ON s.id = r.ver_secretaria_id AND s.ativo
               WHERE r.secretaria_id = public.minha_secretaria()));
$f$;

-- Totais do periodo por secretaria: a propria + as liberadas (superadmin: todas as ativas)
CREATE OR REPLACE FUNCTION public.comparar_secretarias(p_ini date, p_fim date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v_me integer := public.minha_secretaria();
BEGIN
  IF NOT public.is_admin() OR v_me IS NULL THEN
    RAISE EXCEPTION 'Sem permissao.';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'secretaria_id', s.id, 'nome', s.nome, 'sigla', s.sigla, 'propria', (s.id = v_me),
      'viagens', t.viagens, 'pessoas', t.pessoas, 'canceladas', t.canceladas,
      'desprezadas', t.desprezadas, 'antecedencia_media', t.antecedencia)
      ORDER BY (s.id = v_me) DESC, s.nome)
    FROM public.secretarias s
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS viagens,
             COALESCE(sum(x.qtd_pessoas), 0)::int AS pessoas,
             count(*) FILTER (WHERE x.status = 'Cancelada')::int AS canceladas,
             count(*) FILTER (WHERE x.status = 'Desprezado')::int AS desprezadas,
             round(avg((x.data_viagem - (x.data_solicitacao AT TIME ZONE 'America/Sao_Paulo')::date))
                   FILTER (WHERE x.data_solicitacao IS NOT NULL
                           AND x.data_viagem >= (x.data_solicitacao AT TIME ZONE 'America/Sao_Paulo')::date), 1) AS antecedencia
      FROM public.solicitacoes x
      WHERE x.secretaria_id = s.id AND x.data_viagem BETWEEN p_ini AND p_fim) t
    WHERE s.ativo AND (s.id = v_me
          OR public.is_superadmin()
          OR EXISTS (SELECT 1 FROM public.secretaria_relatorios r WHERE r.secretaria_id = v_me AND r.ver_secretaria_id = s.id))
  ), '[]'::jsonb);
END;
$f$;

REVOKE ALL ON FUNCTION public.tenho_comparacao_secretarias() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.comparar_secretarias(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenho_comparacao_secretarias() TO authenticated;
GRANT EXECUTE ON FUNCTION public.comparar_secretarias(date, date) TO authenticated;

SELECT 'RESULTADO' AS item, 'CONFERENCIA OK' AS valor;
