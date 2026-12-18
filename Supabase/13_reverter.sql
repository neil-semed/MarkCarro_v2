-- ============================================================================
-- MARKCARRO - 13 REVERTER: volta ao comportamento anterior à blindagem do banco.
-- (Não mexe em dados.) Depois de reverter, o Bora Lá volta a receber telefone e nome completo.
-- ============================================================================
DROP TRIGGER IF EXISTS mc13_proteger_email_profiles ON public.profiles;
DROP FUNCTION IF EXISTS public.mc13_proteger_email_profiles();
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles','solicitacoes','notificacoes'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS mc13_limpar_texto ON public.%I', t);
    END IF;
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.mc13_limpar_texto();

-- agenda pública como era (com dados do solicitante também para anon)
CREATE OR REPLACE FUNCTION public.agenda_publica_veiculos(p_desde date, p_ate date)
 RETURNS TABLE(sistema text, placa text, motorista text, sentido text, data_viagem date, hora_saida time without time zone, hora_retorno time without time zone, detalhe text, status text, origem text, destino text, qtd_pessoas integer, nome_solicitante text, telefone_solicitante text, justificativa text)
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS
$f$
  WITH limites AS (
    SELECT p_desde AS desde, p_ate AS ate
  ),
  base AS (
    SELECT
      s.data_viagem, s.hora_saida, s.hora_retorno, s.origem, s.destino, s.status, s.qtd_pessoas,
      COALESCE(s.nome_ext, s.email_solicitante) AS nome_solicitante,
      s.telefone_ext AS telefone_solicitante,
      s.justificativa AS justificativa,
      p_ida.placa AS placa_ida, p_ida.nome AS nome_ida,
      p_volta.placa AS placa_volta, p_volta.nome AS nome_volta
    FROM public.solicitacoes s
    LEFT JOIN public.profiles p_ida ON p_ida.email = s.condutor_ida
    LEFT JOIN public.profiles p_volta ON p_volta.email = s.condutor_volta
    CROSS JOIN limites l
    WHERE s.status = 'Confirmada'
      AND EXISTS (SELECT 1 FROM public.secretarias sc WHERE sc.id = s.secretaria_id AND sc.agenda_combinada AND sc.ativo)
      AND (s.condutor_ida IS NOT NULL OR s.condutor_volta IS NOT NULL)
      AND s.data_viagem BETWEEN l.desde AND l.ate
      AND (l.ate - l.desde) <= 90
  ),
  pares AS (
    SELECT
      data_viagem, hora_saida, hora_retorno, origem, destino, status, qtd_pessoas,
      nome_solicitante, telefone_solicitante, justificativa,
      placa_ida AS placa, nome_ida AS motorista,
      CASE WHEN placa_ida IS NOT DISTINCT FROM placa_volta THEN 'ambos' ELSE 'ida' END AS sentido
    FROM base
    WHERE placa_ida IS NOT NULL

    UNION ALL

    SELECT
      data_viagem, hora_saida, hora_retorno, origem, destino, status, qtd_pessoas,
      nome_solicitante, telefone_solicitante, justificativa,
      placa_volta AS placa, nome_volta AS motorista, 'volta' AS sentido
    FROM base
    WHERE placa_volta IS NOT NULL
      AND placa_ida IS DISTINCT FROM placa_volta
  )
  SELECT DISTINCT
    'markcarro'::text AS sistema, placa, motorista, sentido, data_viagem, hora_saida, hora_retorno,
    (COALESCE(origem, '') || ' → ' || COALESCE(destino, '')) AS detalhe,
    status, origem, destino, qtd_pessoas, nome_solicitante, telefone_solicitante, justificativa
  FROM pares
  WHERE placa IS NOT NULL
  ORDER BY data_viagem, hora_saida;
$f$;
GRANT EXECUTE ON FUNCTION public.agenda_publica_veiculos(date, date) TO anon, authenticated;
DROP FUNCTION IF EXISTS public.mc13_mascarar_nome(text);

-- cadastro próprio como era
CREATE OR REPLACE FUNCTION public.completar_cadastro_proprio(p_user_id uuid, p_dados jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND created_at > now() - interval '15 minutes'
  ) THEN
    RAISE EXCEPTION 'Cadastro não encontrado ou expirado. Tente se cadastrar novamente.';
  END IF;

  UPDATE public.profiles SET
    telefone = COALESCE(NULLIF(p_dados->>'telefone', ''), telefone),
    unidade = COALESCE(NULLIF(p_dados->>'unidade', ''), unidade),
    setor = COALESCE(NULLIF(p_dados->>'setor', ''), setor),
    placa = COALESCE(NULLIF(p_dados->>'placa', ''), placa),
    modelo = COALESCE(NULLIF(p_dados->>'modelo', ''), modelo),
    capacidade = COALESCE(NULLIF(p_dados->>'capacidade', '')::integer, capacidade),
    categoria = COALESCE(NULLIF(p_dados->>'categoria', ''), categoria),
    cnh = COALESCE(NULLIF(p_dados->>'cnh', ''), cnh),
    validade_cnh = COALESCE(NULLIF(p_dados->>'validade_cnh', '')::date, validade_cnh)
  WHERE id = p_user_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.completar_cadastro_proprio(uuid, jsonb) TO anon, authenticated;
