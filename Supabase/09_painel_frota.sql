-- ============================================================================
-- MARKCARRO - ETAPA 13: Painel da frota (editar condutores) + permissao do superadmin
-- Rode DEPOIS do 08. Seguro rodar mais de uma vez.
--
-- Regras de edicao de condutor:
--   - superadmin edita qualquer condutor;
--   - o Admin da secretaria gestora de frota (DVTI) edita os condutores DA PROPRIA secretaria;
--   - os de OUTRAS secretarias so se o superadmin ligar "Pode editar condutores de outras secretarias"
--     nessa secretaria gestora (coluna frota_edita_outras, desligada por padrao).
-- Para quem nao pode editar, a lista traz so nome, categoria, secretaria, veiculo e situacao
-- (sem e-mail, telefone nem CNH). Veiculos continuam como antes (salvar_veiculo / mover_veiculos).
-- ============================================================================
ALTER TABLE public.secretarias ADD COLUMN IF NOT EXISTS frota_edita_outras boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.pode_editar_condutor_frota(p_secretaria integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.is_superadmin()
        OR (public.eh_gestora_frota() AND (
              p_secretaria = public.minha_secretaria()
              OR EXISTS (SELECT 1 FROM public.secretarias s WHERE s.id = public.minha_secretaria() AND s.frota_edita_outras))) $f$;

-- so o superadmin liga/desliga a permissao
CREATE OR REPLACE FUNCTION public.definir_frota_edita_outras(p_sec integer, p_valor boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin altera esta permissão.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = p_sec AND gestora_frota) THEN
    RAISE EXCEPTION 'Esta secretaria não é gestora de frota.';
  END IF;
  UPDATE public.secretarias SET frota_edita_outras = COALESCE(p_valor, false) WHERE id = p_sec;
END;
$f$;

CREATE OR REPLACE FUNCTION public.listar_condutores_frota() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'categoria', p.categoria, 'secretaria_id', p.secretaria_id, 'secretaria_sigla', s.sigla,
    'veiculo_id', p.veiculo_id, 'placa', COALESCE(v.placa, p.placa), 'ativo', COALESCE(p.ativo, true),
    'editavel', e.ok,
    'email', CASE WHEN e.ok THEN lower(trim(p.email)) END,
    'telefone', CASE WHEN e.ok THEN p.telefone END,
    'cnh', CASE WHEN e.ok THEN p.cnh END,
    'validade_cnh', CASE WHEN e.ok THEN p.validade_cnh END,
    'designado_para', (SELECT sd.sigla FROM public.designacoes_condutor d JOIN public.secretarias sd ON sd.id = d.secretaria_destino_id
                        WHERE d.condutor_id = p.id AND NOT d.cancelada AND d.data_inicio <= public.hoje_br() AND public.hoje_br() <= d.data_fim ORDER BY d.data_fim LIMIT 1),
    'designado_ate', (SELECT d.data_fim FROM public.designacoes_condutor d
                       WHERE d.condutor_id = p.id AND NOT d.cancelada AND d.data_inicio <= public.hoje_br() AND public.hoje_br() <= d.data_fim ORDER BY d.data_fim LIMIT 1))
  FROM public.profiles p
  JOIN public.secretarias s ON s.id = p.secretaria_id
  LEFT JOIN public.veiculos v ON v.id = p.veiculo_id
  CROSS JOIN LATERAL (SELECT public.pode_editar_condutor_frota(p.secretaria_id) AS ok) e
  WHERE p.tipo = 'condutor'
  ORDER BY p.nome;
END;
$f$;

CREATE OR REPLACE FUNCTION public.salvar_condutor_frota(p_id uuid, p_dados jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record; v_nome text := trim(COALESCE(p_dados->>'nome', '')); v_vei integer; v_tem_vei boolean := p_dados ? 'veiculo_id'; v record;
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = p_id AND tipo = 'condutor';
  IF NOT FOUND THEN RAISE EXCEPTION 'Condutor inexistente.'; END IF;
  IF NOT public.pode_editar_condutor_frota(p.secretaria_id) THEN
    RAISE EXCEPTION 'Sem permissão para editar condutores de outra secretaria. Peça ao superadmin.';
  END IF;
  IF v_nome = '' THEN RAISE EXCEPTION 'Informe o nome do condutor.'; END IF;

  IF v_tem_vei THEN
    v_vei := NULLIF(p_dados->>'veiculo_id', '')::integer;
    IF v_vei IS NOT NULL THEN
      SELECT * INTO v FROM public.veiculos WHERE id = v_vei;
      IF NOT FOUND THEN RAISE EXCEPTION 'Veículo inexistente.'; END IF;
      IF v.secretaria_id IS DISTINCT FROM p.secretaria_id THEN RAISE EXCEPTION 'Este veículo não pertence à secretaria do condutor.'; END IF;
      IF NOT public.is_superadmin() AND v.gestora_id IS DISTINCT FROM public.minha_secretaria() THEN RAISE EXCEPTION 'Este veículo pertence a outra gestora.'; END IF;
    END IF;
  END IF;

  UPDATE public.profiles SET
    nome = v_nome,
    telefone = NULLIF(trim(COALESCE(p_dados->>'telefone', '')), ''),
    categoria = NULLIF(trim(COALESCE(p_dados->>'categoria', '')), ''),
    cnh = NULLIF(trim(COALESCE(p_dados->>'cnh', '')), ''),
    validade_cnh = NULLIF(p_dados->>'validade_cnh', '')::date,
    ativo = COALESCE((p_dados->>'ativo')::boolean, ativo)
  WHERE id = p_id;
  IF v_tem_vei THEN
    IF v_vei IS NULL THEN UPDATE public.profiles SET veiculo_id = NULL, placa = NULL, modelo = NULL, capacidade = NULL WHERE id = p_id;
    ELSE UPDATE public.profiles SET veiculo_id = v_vei WHERE id = p_id; END IF;
  END IF;
END;
$f$;

REVOKE ALL ON FUNCTION public.pode_editar_condutor_frota(integer), public.definir_frota_edita_outras(integer, boolean),
  public.listar_condutores_frota(), public.salvar_condutor_frota(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_editar_condutor_frota(integer), public.definir_frota_edita_outras(integer, boolean),
  public.listar_condutores_frota(), public.salvar_condutor_frota(uuid, jsonb) TO authenticated;
