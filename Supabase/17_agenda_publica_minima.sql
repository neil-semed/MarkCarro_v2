-- ============================================================================
-- MARKCARRO - 17: agenda publica com o minimo de dados pessoais (LGPD, art. 6o, III e VII)
-- A funcao agenda_publica_veiculos pode ser chamada sem login (o Bora Lá usa). Ate hoje ela
-- devolvia nome/e-mail e telefone do solicitante e a justificativa. A partir daqui devolve so
-- o necessario para a listagem combinada: placa, motorista, horarios, origem, destino,
-- quantidade de pessoas e "Unidade · Setor" no lugar do nome do solicitante.
-- As colunas continuam as mesmas: o Bora Lá nao precisa mudar nada (telefone e justificativa
-- chegam vazios e o card dele simplesmente nao mostra essas linhas).
-- Reverter: 17_reverter.sql
-- ============================================================================
CREATE OR REPLACE FUNCTION public.agenda_publica_veiculos(p_desde date, p_ate date)
RETURNS TABLE (
  sistema text, placa text, motorista text, sentido text, data_viagem date,
  hora_saida time, hora_retorno time, detalhe text, status text, origem text, destino text,
  qtd_pessoas int, nome_solicitante text, telefone_solicitante text, justificativa text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  WITH base AS (
    SELECT s.data_viagem, s.hora_saida, s.hora_retorno, s.origem, s.destino, s.status, s.qtd_pessoas,
           NULLIF(concat_ws(' · ', NULLIF(btrim(s.unidade), ''), NULLIF(btrim(s.setor), '')), '') AS setor_solic,
           p_ida.placa AS placa_ida, p_ida.nome AS nome_ida,
           p_volta.placa AS placa_volta, p_volta.nome AS nome_volta
      FROM public.solicitacoes s
      LEFT JOIN public.profiles p_ida ON p_ida.email = s.condutor_ida
      LEFT JOIN public.profiles p_volta ON p_volta.email = s.condutor_volta
     WHERE s.status = 'Confirmada'
       AND (s.condutor_ida IS NOT NULL OR s.condutor_volta IS NOT NULL)
       AND p_desde IS NOT NULL AND p_ate IS NOT NULL
       AND s.data_viagem BETWEEN p_desde AND p_ate
       AND (p_ate - p_desde) <= 90
  ),
  pares AS (
    SELECT data_viagem, hora_saida, hora_retorno, origem, destino, status, qtd_pessoas, setor_solic,
           placa_ida AS placa, nome_ida AS motorista,
           CASE WHEN placa_ida IS NOT DISTINCT FROM placa_volta THEN 'ambos' ELSE 'ida' END AS sentido
      FROM base WHERE placa_ida IS NOT NULL
    UNION ALL
    SELECT data_viagem, hora_saida, hora_retorno, origem, destino, status, qtd_pessoas, setor_solic,
           placa_volta, nome_volta, 'volta'
      FROM base WHERE placa_volta IS NOT NULL AND placa_ida IS DISTINCT FROM placa_volta
  )
  SELECT DISTINCT 'markcarro'::text, placa, motorista, sentido, data_viagem, hora_saida, hora_retorno,
         (COALESCE(origem, '') || ' → ' || COALESCE(destino, '')), status, origem, destino, qtd_pessoas,
         setor_solic, NULL::text, NULL::text
    FROM pares
   WHERE placa IS NOT NULL
   ORDER BY data_viagem, hora_saida;
$$;
REVOKE ALL ON FUNCTION public.agenda_publica_veiculos(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agenda_publica_veiculos(date, date) TO anon, authenticated;
