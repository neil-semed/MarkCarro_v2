-- ETAPA 16 - reverter (volta ao comportamento da Etapa 13/04). Perde apenas a lista de quem tinha a permissao.
DROP FUNCTION IF EXISTS public.minha_gestao_condutores();
DROP FUNCTION IF EXISTS public.listar_gestao_condutores();
DROP FUNCTION IF EXISTS public.definir_gestao_condutores(uuid, boolean);
DROP FUNCTION IF EXISTS public.mover_condutor(uuid, integer);
CREATE OR REPLACE FUNCTION public.pode_editar_condutor_frota(p_secretaria integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.is_superadmin()
        OR (public.eh_gestora_frota() AND (
              p_secretaria = public.minha_secretaria()
              OR EXISTS (SELECT 1 FROM public.secretarias s WHERE s.id = public.minha_secretaria() AND s.frota_edita_outras))) $f$;
CREATE OR REPLACE FUNCTION public.proteger_colunas_privilegiadas_profiles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT is_admin() THEN
    NEW.tipo := OLD.tipo; NEW.ativo := OLD.ativo; NEW.ver_agenda_geral := OLD.ver_agenda_geral;
    NEW.cooperativa_id := OLD.cooperativa_id; NEW.perfil_acesso_id := OLD.perfil_acesso_id;
  END IF;
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    NEW.superadmin := OLD.superadmin; NEW.secretaria_id := OLD.secretaria_id; NEW.secretaria_ativa_id := OLD.secretaria_ativa_id;
  END IF;
  RETURN NEW;
END;
$f$;
CREATE OR REPLACE FUNCTION public.admin_upsert_perfil(p_user_id uuid, p_dados jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v_atual integer; v_sec integer;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem completar cadastro de usuário.';
  END IF;

  SELECT secretaria_id INTO v_atual FROM public.profiles WHERE id = p_user_id;
  IF v_atual IS NOT NULL AND NOT public.is_superadmin() AND NOT public.pode_ver_secretaria(v_atual) THEN
    RAISE EXCEPTION 'Este usuário pertence a outra secretaria.';
  END IF;
  IF public.is_superadmin() THEN
    v_sec := COALESCE(NULLIF(p_dados->>'secretaria_id', '')::integer, public.minha_secretaria(), v_atual);
  ELSE
    v_sec := COALESCE(v_atual, public.minha_secretaria());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = v_sec) THEN
    RAISE EXCEPTION 'Secretaria inválida.';
  END IF;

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
    secretaria_id = CASE WHEN public.is_superadmin() THEN EXCLUDED.secretaria_id ELSE public.profiles.secretaria_id END;
END;
$f$;
DROP FUNCTION IF EXISTS public._checar_troca_secretaria_condutor(uuid);
DROP FUNCTION IF EXISTS public.pode_gestao_condutores();
DROP TABLE IF EXISTS public.gestores_condutores;
