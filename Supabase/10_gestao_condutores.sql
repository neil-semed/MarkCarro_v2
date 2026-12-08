-- ============================================================================
-- MARKCARRO - ETAPA 16: permissao especial "Gestao de condutores entre secretarias"
-- Rode DEPOIS do 09. Seguro rodar mais de uma vez.
--
-- O superadmin liga a permissao, usuario por usuario (so Admin de secretaria gestora de frota, ex.: DVTI).
-- Quem tem a permissao pode: CADASTRAR, EDITAR e MOVER condutores entre secretarias.
-- Quem tem a permissao NAO ganha poder sobre viagens: continua so atribuindo/alterando viagens da propria secretaria.
-- Sem a permissao, tudo continua como antes (a Etapa 13 e as designacoes temporarias nao mudam).
-- Mover um condutor e bloqueado se ele tem viagem futura, veiculo vinculado ou designacao vigente/futura.
-- ============================================================================

-- 1. Quem tem a permissao (tabela fechada: sem acesso direto, so pelas funcoes abaixo) -------------
CREATE TABLE IF NOT EXISTS public.gestores_condutores (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  concedido_por uuid,
  concedido_em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gestores_condutores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gestores_condutores FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.pode_gestao_condutores() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.is_superadmin()
        OR (public.eh_gestora_frota() AND EXISTS (SELECT 1 FROM public.gestores_condutores g WHERE g.user_id = auth.uid())) $f$;

-- 2. A coluna secretaria_id continua protegida; so passa quando a funcao autorizada sinaliza o condutor ----------
CREATE OR REPLACE FUNCTION public.proteger_colunas_privilegiadas_profiles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT is_admin() THEN
    NEW.tipo := OLD.tipo;
    NEW.ativo := OLD.ativo;
    NEW.ver_agenda_geral := OLD.ver_agenda_geral;
    NEW.cooperativa_id := OLD.cooperativa_id;
    NEW.perfil_acesso_id := OLD.perfil_acesso_id;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    NEW.superadmin := OLD.superadmin;              -- ninguem vira superadmin pelo aplicativo
    IF COALESCE(current_setting('mc.mover_condutor', true), '') <> NEW.id::text THEN
      NEW.secretaria_id := OLD.secretaria_id;      -- exceto a funcao de mover condutor, ja autorizada
    END IF;
    NEW.secretaria_ativa_id := OLD.secretaria_ativa_id;
  END IF;
  RETURN NEW;
END;
$f$;

-- 3. Quem edita condutor: acrescenta quem tem a permissao especial --------------------------------------------
CREATE OR REPLACE FUNCTION public.pode_editar_condutor_frota(p_secretaria integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.is_superadmin()
        OR public.pode_gestao_condutores()
        OR (public.eh_gestora_frota() AND (
              p_secretaria = public.minha_secretaria()
              OR EXISTS (SELECT 1 FROM public.secretarias s WHERE s.id = public.minha_secretaria() AND s.frota_edita_outras))) $f$;

-- 4. Verificacoes antes de trocar o condutor de secretaria (erro explica o que resolver) -----------------------
CREATE OR REPLACE FUNCTION public._checar_troca_secretaria_condutor(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record; placa text; viagens integer; datas text; desig integer;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = p_id;
  IF NOT FOUND THEN RETURN; END IF;
  IF p.veiculo_id IS NOT NULL THEN
    SELECT v.placa INTO placa FROM public.veiculos v WHERE v.id = p.veiculo_id;
    RAISE EXCEPTION 'O condutor % está vinculado ao veículo %. Desvincule o veículo antes de mover.', p.nome, COALESCE(placa, '?');
  END IF;
  SELECT count(*), string_agg(DISTINCT to_char(s.data_viagem, 'DD/MM'), ', ') INTO viagens, datas
  FROM public.solicitacoes s
  WHERE (lower(trim(s.condutor_ida)) = lower(trim(p.email)) OR lower(trim(s.condutor_volta)) = lower(trim(p.email)))
    AND s.data_viagem >= public.hoje_br()
    AND COALESCE(s.status, '') NOT ILIKE 'cancel%' AND COALESCE(s.status, '') NOT ILIKE 'rejeit%';
  IF viagens > 0 THEN
    RAISE EXCEPTION 'O condutor % tem % viagem(ns) futura(s) (%). Peça à secretaria de origem para reatribuir antes de mover.', p.nome, viagens, datas;
  END IF;
  SELECT count(*) INTO desig FROM public.designacoes_condutor d WHERE d.condutor_id = p_id AND NOT d.cancelada AND d.data_fim >= public.hoje_br();
  IF desig > 0 THEN
    RAISE EXCEPTION 'O condutor % tem designação vigente ou futura. Cancele a designação antes de mover.', p.nome;
  END IF;
END;
$f$;
REVOKE ALL ON FUNCTION public._checar_troca_secretaria_condutor(uuid) FROM PUBLIC, anon, authenticated;

-- 5. Mover condutor entre secretarias (definitivo) -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mover_condutor(p_id uuid, p_sec integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record;
BEGIN
  IF NOT public.pode_gestao_condutores() THEN RAISE EXCEPTION 'Sem permissão para mover condutores entre secretarias.'; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = p_id AND tipo = 'condutor';
  IF NOT FOUND THEN RAISE EXCEPTION 'Condutor inexistente.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = p_sec AND ativo) THEN RAISE EXCEPTION 'Secretaria inexistente ou desativada.'; END IF;
  IF p.secretaria_id IS NOT DISTINCT FROM p_sec THEN RETURN; END IF;
  PERFORM public._checar_troca_secretaria_condutor(p_id);
  PERFORM set_config('mc.mover_condutor', p_id::text, true);
  UPDATE public.profiles SET secretaria_id = p_sec, cooperativa_id = NULL WHERE id = p_id;
  PERFORM set_config('mc.mover_condutor', '', true);
END;
$f$;

-- 6. Cadastro de condutor em qualquer secretaria: admin_upsert_perfil passa a aceitar a permissao --------------
CREATE OR REPLACE FUNCTION public.admin_upsert_perfil(p_user_id uuid, p_dados jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v_atual integer; v_tipo_atual text; v_sec integer; v_gestao boolean;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem completar cadastro de usuário.';
  END IF;

  SELECT secretaria_id, tipo INTO v_atual, v_tipo_atual FROM public.profiles WHERE id = p_user_id;
  v_gestao := public.pode_gestao_condutores() AND NOT public.is_superadmin()
              AND COALESCE(p_dados->>'tipo', '') = 'condutor' AND (v_tipo_atual IS NULL OR v_tipo_atual = 'condutor');

  IF v_atual IS NOT NULL AND NOT public.is_superadmin() AND NOT v_gestao AND NOT public.pode_ver_secretaria(v_atual) THEN
    RAISE EXCEPTION 'Este usuário pertence a outra secretaria.';
  END IF;
  IF public.is_superadmin() THEN
    v_sec := COALESCE(NULLIF(p_dados->>'secretaria_id', '')::integer, public.minha_secretaria(), v_atual);
  ELSIF v_gestao THEN
    v_sec := COALESCE(NULLIF(p_dados->>'secretaria_id', '')::integer, v_atual, public.minha_secretaria());
    IF v_atual IS NOT NULL AND v_sec IS DISTINCT FROM v_atual THEN
      PERFORM public._checar_troca_secretaria_condutor(p_user_id);
    END IF;
  ELSE
    v_sec := COALESCE(v_atual, public.minha_secretaria());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = v_sec) THEN
    RAISE EXCEPTION 'Secretaria inválida.';
  END IF;
  IF v_gestao THEN PERFORM set_config('mc.mover_condutor', p_user_id::text, true); END IF;

  INSERT INTO public.profiles (
    id, tipo, nome, email, telefone, unidade, setor, placa, modelo,
    capacidade, categoria, cooperativa_id, cnh, validade_cnh, ativo,
    ver_agenda_geral, perfil_acesso_id, secretaria_id, situacao_conta, situacao_em, situacao_por
  ) VALUES (
    p_user_id,
    p_dados->>'tipo',
    COALESCE(p_dados->>'nome', ''),
    lower(trim(p_dados->>'email')),
    p_dados->>'telefone',
    p_dados->>'unidade',
    p_dados->>'setor',
    p_dados->>'placa',
    p_dados->>'modelo',
    NULLIF(p_dados->>'capacidade', '')::integer,
    p_dados->>'categoria',
    NULLIF(p_dados->>'cooperativa_id', '')::integer,
    p_dados->>'cnh',
    NULLIF(p_dados->>'validade_cnh', '')::date,
    true,
    COALESCE((p_dados->>'ver_agenda_geral')::boolean, false),
    NULLIF(p_dados->>'perfil_acesso_id', '')::uuid,
    v_sec, 'aprovado', now(), auth.uid()
  )
  ON CONFLICT (id) DO UPDATE SET
    tipo = EXCLUDED.tipo,
    nome = EXCLUDED.nome,
    email = EXCLUDED.email,
    telefone = COALESCE(EXCLUDED.telefone, public.profiles.telefone),
    unidade = COALESCE(EXCLUDED.unidade, public.profiles.unidade),
    setor = COALESCE(EXCLUDED.setor, public.profiles.setor),
    placa = COALESCE(EXCLUDED.placa, public.profiles.placa),
    modelo = COALESCE(EXCLUDED.modelo, public.profiles.modelo),
    capacidade = COALESCE(EXCLUDED.capacidade, public.profiles.capacidade),
    categoria = COALESCE(EXCLUDED.categoria, public.profiles.categoria),
    cooperativa_id = COALESCE(EXCLUDED.cooperativa_id, public.profiles.cooperativa_id),
    cnh = COALESCE(EXCLUDED.cnh, public.profiles.cnh),
    validade_cnh = COALESCE(EXCLUDED.validade_cnh, public.profiles.validade_cnh),
    ativo = true,
    situacao_conta = 'aprovado',
    situacao_em = now(),
    situacao_por = auth.uid(),
    perfil_acesso_id = COALESCE(EXCLUDED.perfil_acesso_id, public.profiles.perfil_acesso_id),
    secretaria_id = CASE WHEN public.is_superadmin() OR v_gestao THEN EXCLUDED.secretaria_id ELSE public.profiles.secretaria_id END;
  IF v_gestao THEN PERFORM set_config('mc.mover_condutor', '', true); END IF;
END;
$f$;

-- 7. Superadmin concede / retira a permissao --------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.definir_gestao_condutores(p_user uuid, p_valor boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin altera esta permissão.'; END IF;
  SELECT pr.*, s.gestora_frota AS sec_gestora INTO p FROM public.profiles pr LEFT JOIN public.secretarias s ON s.id = pr.secretaria_id WHERE pr.id = p_user;
  IF NOT FOUND OR p.tipo <> 'admin' THEN RAISE EXCEPTION 'A permissão vale só para Admin de secretaria.'; END IF;
  IF COALESCE(p_valor, false) THEN
    IF NOT COALESCE(p.sec_gestora, false) THEN RAISE EXCEPTION 'A permissão vale só para Admin de secretaria gestora de frota (ex.: DVTI).'; END IF;
    INSERT INTO public.gestores_condutores(user_id, concedido_por) VALUES (p_user, auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  ELSE
    DELETE FROM public.gestores_condutores WHERE user_id = p_user;
  END IF;
END;
$f$;

-- admins que podem receber a permissao (so o superadmin ve) ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listar_gestao_condutores() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin vê esta lista.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object('id', p.id, 'nome', p.nome, 'email', lower(trim(p.email)), 'secretaria_sigla', s.sigla,
                            'tem', EXISTS (SELECT 1 FROM public.gestores_condutores g WHERE g.user_id = p.id))
  FROM public.profiles p JOIN public.secretarias s ON s.id = p.secretaria_id
  WHERE p.tipo = 'admin' AND COALESCE(p.ativo, true) AND NOT COALESCE(p.superadmin, false) AND s.gestora_frota AND s.ativo
  ORDER BY s.sigla, p.nome;
END;
$f$;

-- a tela pergunta se mostra os botoes de cadastrar/mover -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.minha_gestao_condutores() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.pode_gestao_condutores() $f$;

DO $$
BEGIN
  EXECUTE 'REVOKE ALL ON FUNCTION public.mover_condutor(uuid, integer), public.definir_gestao_condutores(uuid, boolean), public.listar_gestao_condutores(), public.minha_gestao_condutores() FROM PUBLIC, anon';
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.mover_condutor(uuid, integer), public.definir_gestao_condutores(uuid, boolean), public.listar_gestao_condutores(), public.minha_gestao_condutores() TO authenticated';
END $$;
