-- ============================================================================
-- MARKCARRO - 04: CONTAS COM APROVACAO (ETAPA 4)
-- ============================================================================
-- ANTES: backup verde (Actions > Backup Supabase) e as etapas 01, 02 e 03 ja aplicadas.
-- COMO: Supabase > SQL Editor > New query > cole TUDO > Run. Uma unica vez.
-- TUDO OU NADA: uma unica transacao; se qualquer verificacao falhar, NADA e gravado.
-- REGRA NOVA: quem se cadastra sozinho escolhe a secretaria e fica "pendente" (sem acesso)
-- ate o Admin da secretaria (ou o superadmin) aprovar. Contas que ja existem continuam ativas.
-- Contas criadas por um Admin ja nascem aprovadas, sempre na secretaria dele.
-- NAO apaga nada. Resultado: ultima tela mostra "CONFERENCIA OK".
-- ============================================================================

-- 0. Pre-checagens -------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.veiculos') IS NULL THEN
    RAISE EXCEPTION 'Rode primeiro o 03_frota_cooperativas_locais.sql. Nada foi alterado.';
  END IF;
  IF to_regprocedure('public.decidir_cadastro(uuid,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Esta etapa ja foi aplicada. Nada foi alterado.';
  END IF;
END $$;

-- 1. Guarda o estado atual -------------------------------------------------------
INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'contagem04', 'profiles', count(*)::text FROM public.profiles;
INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'contagem04', 'ativos', count(*)::text FROM public.profiles WHERE COALESCE(ativo, true);
INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'funcao04', p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('handle_new_user', 'admin_upsert_perfil');

-- 2. Situacao da conta ---------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS situacao_conta text NOT NULL DEFAULT 'aprovado'
  CHECK (situacao_conta IN ('pendente', 'aprovado', 'recusado'));
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS situacao_em timestamptz;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS situacao_por uuid;
CREATE INDEX IF NOT EXISTS profiles_situacao_idx ON public.profiles (situacao_conta) WHERE situacao_conta <> 'aprovado';

-- regra de ouro: so conta aprovada pode ficar ativa; so Admin muda a situacao
CREATE OR REPLACE FUNCTION public.mc4_situacao_conta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      NEW.situacao_conta := 'pendente'; NEW.situacao_em := NULL; NEW.situacao_por := NULL;
    END IF;
  ELSIF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.situacao_conta := OLD.situacao_conta; NEW.situacao_em := OLD.situacao_em; NEW.situacao_por := OLD.situacao_por;
  END IF;
  IF NEW.situacao_conta <> 'aprovado' THEN NEW.ativo := false; END IF;
  RETURN NEW;
END;
$f$;
CREATE TRIGGER mc4_situacao_conta BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.mc4_situacao_conta();

-- 3. Cadastro pela tela "Criar conta": nasce pendente, na secretaria escolhida --------------
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE
  m jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  tipo_solicitado TEXT := COALESCE(m->>'tipo', 'solicitante');
  cap INTEGER;
  val DATE;
  sec INTEGER;
BEGIN
  IF tipo_solicitado NOT IN ('solicitante', 'condutor') THEN
    tipo_solicitado := 'solicitante';
  END IF;
  BEGIN cap := NULLIF(m->>'capacidade', '')::integer; EXCEPTION WHEN OTHERS THEN cap := NULL; END;
  BEGIN val := NULLIF(m->>'validade_cnh', '')::date;  EXCEPTION WHEN OTHERS THEN val := NULL; END;
  BEGIN sec := NULLIF(m->>'secretaria_id', '')::integer; EXCEPTION WHEN OTHERS THEN sec := NULL; END;
  IF sec IS NULL OR NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = sec AND ativo) THEN
    sec := public.secretaria_padrao();
  END IF;
  BEGIN
    INSERT INTO public.profiles (id, tipo, nome, email, ativo, telefone, unidade, setor, placa, modelo, capacidade, categoria, cnh, validade_cnh, secretaria_id, situacao_conta)
    VALUES (
      NEW.id, tipo_solicitado, COALESCE(m->>'nome', ''), NEW.email, false,
      NULLIF(m->>'telefone', ''), NULLIF(m->>'unidade', ''), NULLIF(m->>'setor', ''),
      NULLIF(m->>'placa', ''), NULLIF(m->>'modelo', ''), cap,
      NULLIF(m->>'categoria', ''), NULLIF(m->>'cnh', ''), val, sec, 'pendente'
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user: falha ao criar profiles para % (%): %', NEW.email, NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$f$;

-- 4. Conta criada por Admin: ja nasce aprovada, na secretaria dele ----------------------------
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

-- 5. Lista publica de secretarias (tela "Criar conta", sem login) ------------------------------
CREATE OR REPLACE FUNCTION public.listar_secretarias_publicas() RETURNS TABLE(id integer, nome text, sigla text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT s.id, s.nome, s.sigla FROM public.secretarias s WHERE s.ativo ORDER BY s.nome $f$;
GRANT EXECUTE ON FUNCTION public.listar_secretarias_publicas() TO anon, authenticated;

-- 6. Situacao da propria conta (funciona mesmo sem acesso: usada na tela de login) ---------------
CREATE OR REPLACE FUNCTION public.minha_situacao_conta() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT jsonb_build_object('situacao', p.situacao_conta, 'secretaria_nome', COALESCE(s.sigla, s.nome))
  FROM public.profiles p LEFT JOIN public.secretarias s ON s.id = p.secretaria_id
  WHERE p.id = auth.uid()
$f$;
GRANT EXECUTE ON FUNCTION public.minha_situacao_conta() TO authenticated;

-- 7. Aprovacao ------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.listar_cadastros_pendentes() RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT jsonb_build_object('id', p.id, 'nome', p.nome, 'email', p.email, 'tipo', p.tipo, 'telefone', p.telefone,
           'unidade', p.unidade, 'setor', p.setor, 'situacao', p.situacao_conta, 'criado_em', p.created_at,
           'secretaria_id', p.secretaria_id, 'secretaria_sigla', COALESCE(s.sigla, s.nome))
  FROM public.profiles p LEFT JOIN public.secretarias s ON s.id = p.secretaria_id
  WHERE public.is_admin() AND p.situacao_conta <> 'aprovado' AND NOT p.superadmin
    AND (public.is_superadmin() OR p.secretaria_id = public.minha_secretaria())
  ORDER BY (p.situacao_conta = 'pendente') DESC, p.created_at DESC
$f$;
GRANT EXECUTE ON FUNCTION public.listar_cadastros_pendentes() TO authenticated;

CREATE OR REPLACE FUNCTION public.contar_cadastros_pendentes() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT CASE WHEN public.is_admin() THEN
    (SELECT count(*)::integer FROM public.profiles p WHERE p.situacao_conta = 'pendente' AND NOT p.superadmin
       AND (public.is_superadmin() OR p.secretaria_id = public.minha_secretaria()))
  ELSE 0 END
$f$;
GRANT EXECUTE ON FUNCTION public.contar_cadastros_pendentes() TO authenticated;

CREATE OR REPLACE FUNCTION public.decidir_cadastro(p_user_id uuid, p_decisao text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v record;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Apenas administradores podem aprovar cadastros.';
  END IF;
  IF p_decisao NOT IN ('aprovar', 'recusar', 'reabrir') THEN
    RAISE EXCEPTION 'Decisão inválida.';
  END IF;
  SELECT id, secretaria_id, situacao_conta, superadmin INTO v FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR v.superadmin OR p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cadastro não encontrado.';
  END IF;
  IF NOT public.is_superadmin() AND v.secretaria_id IS DISTINCT FROM public.minha_secretaria() THEN
    RAISE EXCEPTION 'Este cadastro pertence a outra secretaria.';
  END IF;
  IF p_decisao = 'aprovar' THEN
    IF v.situacao_conta <> 'pendente' THEN RAISE EXCEPTION 'Este cadastro não está aguardando aprovação.'; END IF;
    UPDATE public.profiles SET situacao_conta = 'aprovado', ativo = true, situacao_em = now(), situacao_por = auth.uid() WHERE id = p_user_id;
  ELSIF p_decisao = 'recusar' THEN
    IF v.situacao_conta <> 'pendente' THEN RAISE EXCEPTION 'Este cadastro não está aguardando aprovação.'; END IF;
    UPDATE public.profiles SET situacao_conta = 'recusado', ativo = false, situacao_em = now(), situacao_por = auth.uid() WHERE id = p_user_id;
  ELSE
    IF v.situacao_conta <> 'recusado' THEN RAISE EXCEPTION 'Só cadastros recusados podem ser reabertos.'; END IF;
    UPDATE public.profiles SET situacao_conta = 'pendente', ativo = false, situacao_em = now(), situacao_por = auth.uid() WHERE id = p_user_id;
  END IF;
END;
$f$;
GRANT EXECUTE ON FUNCTION public.decidir_cadastro(uuid, text) TO authenticated;

-- 8. Verificacoes finais (qualquer falha desfaz tudo) -----------------------------------------------------------
DO $$
DECLARE antes bigint; depois bigint;
BEGIN
  SELECT definicao::bigint INTO antes FROM public.migracao_01_backup WHERE tipo = 'contagem04' AND nome = 'profiles';
  SELECT count(*) INTO depois FROM public.profiles;
  IF antes <> depois THEN RAISE EXCEPTION 'Quantidade de perfis mudou. Nada foi alterado.'; END IF;
  SELECT definicao::bigint INTO antes FROM public.migracao_01_backup WHERE tipo = 'contagem04' AND nome = 'ativos';
  SELECT count(*) INTO depois FROM public.profiles WHERE COALESCE(ativo, true);
  IF antes <> depois THEN RAISE EXCEPTION 'Contas ativas mudaram. Nada foi alterado.'; END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE situacao_conta <> 'aprovado' AND COALESCE(ativo, true)) THEN
    RAISE EXCEPTION 'Alguma conta ativa nao ficou aprovada. Nada foi alterado.';
  END IF;
END $$;

-- 9. Conferencia exibida na tela -------------------------------------------------------------------------------------
SELECT 'contas existentes (ativas = aprovadas)' AS item, count(*)::text AS valor FROM public.profiles
UNION ALL SELECT 'RESULTADO', 'CONFERENCIA OK';
