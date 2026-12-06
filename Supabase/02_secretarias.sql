-- ============================================================================
-- MARKCARRO - 02: TELA DE SECRETARIAS (ETAPA 2)
-- ============================================================================
-- ANTES: backup verde (Actions > Backup Supabase) e a etapa 01 ja aplicada.
-- COMO: Supabase > SQL Editor > New query > cole TUDO > Run. Uma unica vez.
-- TUDO OU NADA: uma unica transacao; se qualquer verificacao falhar, NADA e gravado.
-- SO ADICIONA / TROCA REGRAS: nenhum DELETE de dado, nenhum DROP de tabela/coluna.
-- Regras e funcoes substituidas ficam em migracao_01_backup (02_reverter.sql).
-- RESULTADO: a ultima tela mostra a conferencia (antes x depois) e "CONFERENCIA OK".
-- ============================================================================

-- 0. Pre-checagens -------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.secretarias') IS NULL THEN
    RAISE EXCEPTION 'Rode primeiro o 01_base_secretarias_seguranca.sql. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='secretarias' AND column_name='agenda_combinada') THEN
    RAISE EXCEPTION 'Esta etapa ja foi aplicada. Nada foi alterado.';
  END IF;
END $$;

-- 1. Guarda o estado atual -------------------------------------------------------
DO $$
DECLARE t text; n bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['config_sistema','cooperativas','destinatarios_relatorio','lista_emails_agenda','locais',
      'notificacoes','perfis_acesso','profiles','registros_km','solicitacoes','solicitacoes_historico_status',
      'tabelas_apoio','unidades','secretarias'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', t) INTO n;
    INSERT INTO public.migracao_01_backup(tipo, nome, definicao) VALUES ('contagem02', t, n::text);
  END LOOP;
END $$;

INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'policy02', tablename || '|' || policyname,
  format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s%s%s', policyname, tablename, permissive, cmd,
         array_to_string(roles, ', '),
         CASE WHEN qual IS NOT NULL THEN ' USING (' || qual || ')' ELSE '' END,
         CASE WHEN with_check IS NOT NULL THEN ' WITH CHECK (' || with_check || ')' ELSE '' END)
FROM pg_policies WHERE schemaname = 'public';

INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'funcao02', p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('minha_secretaria','pode_ver_secretaria','admin_upsert_perfil',
  'agenda_publica_veiculos','proteger_colunas_privilegiadas_profiles');

INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'indice02', indexname, indexdef FROM pg_indexes
WHERE schemaname = 'public' AND tablename IN ('unidades','cooperativas','locais','tabelas_apoio')
  AND indexdef ILIKE 'CREATE UNIQUE%' AND indexname NOT LIKE '%\_pkey';

-- 2. Recursos de cada secretaria ---------------------------------------------------
ALTER TABLE public.secretarias ADD COLUMN agenda_combinada boolean NOT NULL DEFAULT false;
ALTER TABLE public.secretarias ADD COLUMN tipos_veiculo text[] NOT NULL DEFAULT ARRAY['Carro','Van','Ônibus','Motocicleta'];
UPDATE public.secretarias SET agenda_combinada = true WHERE id = 1;     -- hoje so a SEMED usa a agenda combinada

-- Quais secretarias cada uma pode ver (apenas numeros agregados; usado na etapa 6)
CREATE TABLE public.secretaria_relatorios (
  secretaria_id integer NOT NULL REFERENCES public.secretarias(id) ON DELETE CASCADE,
  ver_secretaria_id integer NOT NULL REFERENCES public.secretarias(id) ON DELETE CASCADE,
  PRIMARY KEY (secretaria_id, ver_secretaria_id),
  CHECK (secretaria_id <> ver_secretaria_id)
);
ALTER TABLE public.secretaria_relatorios ENABLE ROW LEVEL SECURITY;

-- 3. Secretaria ativa do superadmin ---------------------------------------------------
-- O superadmin trabalha "dentro" de uma secretaria por vez (a propria, ate trocar).
-- Assim as telas dele nunca misturam dados de secretarias diferentes.
ALTER TABLE public.profiles ADD COLUMN secretaria_ativa_id integer REFERENCES public.secretarias(id);

CREATE OR REPLACE FUNCTION public.minha_secretaria() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT CASE WHEN p.superadmin AND p.tipo = 'admin' AND p.secretaria_ativa_id IS NOT NULL
              THEN p.secretaria_ativa_id ELSE p.secretaria_id END
  FROM public.profiles p
  WHERE p.id = auth.uid() AND COALESCE(p.ativo, true) = true
    AND ((p.superadmin AND p.tipo = 'admin')
         OR EXISTS (SELECT 1 FROM public.secretarias s WHERE s.id = p.secretaria_id AND s.ativo))   -- secretaria desativada = sem acesso
$f$;

CREATE OR REPLACE FUNCTION public.pode_ver_secretaria(sec integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT sec IS NOT NULL AND sec = public.minha_secretaria() $f$;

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
    NEW.secretaria_id := OLD.secretaria_id;
    NEW.secretaria_ativa_id := OLD.secretaria_ativa_id;
  END IF;
  RETURN NEW;
END;
$f$;

-- 4. Nomes unicos POR secretaria (permite copiar a estrutura de outra) ----------------------
DO $$
DECLARE r record;
BEGIN
  -- remove as travas de unicidade antigas (sem secretaria) dessas 4 tabelas, quaisquer que sejam os nomes
  FOR r IN SELECT c.conrelid::regclass::text AS tbl, c.conname FROM pg_constraint c
           WHERE c.contype = 'u' AND c.conrelid IN ('public.unidades'::regclass,'public.cooperativas'::regclass,'public.locais'::regclass,'public.tabelas_apoio'::regclass) LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;
  FOR r IN SELECT i.indexrelid::regclass::text AS idx FROM pg_index i
           WHERE i.indisunique AND NOT i.indisprimary
             AND i.indrelid IN ('public.unidades'::regclass,'public.cooperativas'::regclass,'public.locais'::regclass,'public.tabelas_apoio'::regclass) LOOP
    EXECUTE format('DROP INDEX %s', r.idx);
  END LOOP;
END $$;
ALTER TABLE public.unidades ADD CONSTRAINT unidades_secretaria_nome_key UNIQUE (secretaria_id, nome);
ALTER TABLE public.cooperativas ADD CONSTRAINT cooperativas_secretaria_nome_key UNIQUE (secretaria_id, nome);
ALTER TABLE public.locais ADD CONSTRAINT locais_secretaria_nome_key UNIQUE (secretaria_id, nome);
CREATE UNIQUE INDEX idx_tabelas_apoio_unidade_setor ON public.tabelas_apoio (secretaria_id, unidade, setor);

-- 5. Cada secretaria so enxerga as proprias opcoes e definicoes ------------------------------
DROP POLICY "Locais visiveis" ON public.locais;
DROP POLICY "Apoio visivel" ON public.tabelas_apoio;
DROP POLICY "Unidades visiveis para autenticados" ON public.unidades;

-- visitante sem login continua lendo locais e setores (tela "Criar conta"); sera filtrado na etapa 4
CREATE POLICY "mc2 Locais para visitante" ON public.locais FOR SELECT TO anon USING (true);
CREATE POLICY "mc2 Apoio para visitante" ON public.tabelas_apoio FOR SELECT TO anon USING (true);
CREATE POLICY "mc2 Locais da secretaria" ON public.locais FOR SELECT TO authenticated USING (public.pode_ver_secretaria(secretaria_id));
CREATE POLICY "mc2 Apoio da secretaria" ON public.tabelas_apoio FOR SELECT TO authenticated USING (public.pode_ver_secretaria(secretaria_id));
CREATE POLICY "mc2 Unidades da secretaria" ON public.unidades FOR SELECT TO authenticated USING (public.pode_ver_secretaria(secretaria_id));

-- regras da etapa 1 que olhavam a secretaria gravada no perfil: agora olham a secretaria ATIVA e valida
DROP POLICY "mc1 Condutor com agenda geral ve a secretaria" ON public.solicitacoes;
DROP POLICY "mc1 Responsavel de setor atualiza solicitacoes do setor" ON public.solicitacoes;
DROP POLICY "mc1 Solicitante ve solicitacoes do proprio setor" ON public.solicitacoes;
DROP POLICY "mc1 Solicitante ve viagens do dia da secretaria" ON public.solicitacoes;

CREATE POLICY "mc2 Condutor com agenda geral ve a secretaria" ON public.solicitacoes FOR SELECT
  USING (public.pode_ver_secretaria(secretaria_id)
         AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.tipo = 'condutor' AND p.ver_agenda_geral = true));
CREATE POLICY "mc2 Responsavel de setor atualiza solicitacoes do setor" ON public.solicitacoes FOR UPDATE
  USING (public.pode_ver_secretaria(secretaria_id)
         AND EXISTS (SELECT 1 FROM public.tabelas_apoio ta WHERE ta.unidade = solicitacoes.unidade AND ta.setor = solicitacoes.setor
                     AND ta.email = auth.email() AND ta.secretaria_id = solicitacoes.secretaria_id))
  WITH CHECK (public.pode_ver_secretaria(secretaria_id)
         AND EXISTS (SELECT 1 FROM public.tabelas_apoio ta WHERE ta.unidade = solicitacoes.unidade AND ta.setor = solicitacoes.setor
                     AND ta.email = auth.email() AND ta.secretaria_id = solicitacoes.secretaria_id));
CREATE POLICY "mc2 Solicitante ve solicitacoes do proprio setor" ON public.solicitacoes FOR SELECT
  USING (public.pode_ver_secretaria(secretaria_id)
         AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.tipo = 'solicitante'
                     AND p.unidade IS NOT NULL AND p.setor IS NOT NULL AND p.unidade = solicitacoes.unidade AND p.setor = solicitacoes.setor));
CREATE POLICY "mc2 Solicitante ve viagens do dia da secretaria" ON public.solicitacoes FOR SELECT
  USING (public.pode_ver_secretaria(secretaria_id)
         AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.tipo = 'solicitante'));

CREATE POLICY "mc2 Superadmin gerencia liberacoes" ON public.secretaria_relatorios FOR ALL
  USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());
CREATE POLICY "mc2 Admin ve liberacoes da propria secretaria" ON public.secretaria_relatorios FOR SELECT
  USING (public.is_admin() AND public.pode_ver_secretaria(secretaria_id));

-- 6. Funcoes que o superadmin e o aplicativo usam ---------------------------------------------
-- Dados da secretaria em que a pessoa esta trabalhando (nome nas telas, bloqueio se desativada)
CREATE FUNCTION public.minha_secretaria_info() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'sigla', s.sigla, 'endereco', s.endereco, 'telefone', s.telefone, 'email', s.email,
    'ativo', s.ativo, 'agenda_combinada', s.agenda_combinada, 'tipos_veiculo', to_jsonb(s.tipos_veiculo),
    'superadmin', (p.superadmin AND p.tipo = 'admin'), 'secretaria_propria_id', p.secretaria_id)
  FROM public.profiles p
  JOIN public.secretarias s ON s.id = CASE WHEN p.superadmin AND p.tipo = 'admin' AND p.secretaria_ativa_id IS NOT NULL
                                           THEN p.secretaria_ativa_id ELSE p.secretaria_id END
  WHERE p.id = auth.uid()
$f$;

-- Lista da tela Secretarias (so superadmin)
CREATE FUNCTION public.listar_secretarias_resumo() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin acessa as secretarias.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'sigla', s.sigla, 'endereco', s.endereco, 'telefone', s.telefone, 'email', s.email,
    'ativo', s.ativo, 'agenda_combinada', s.agenda_combinada, 'tipos_veiculo', to_jsonb(s.tipos_veiculo),
    'usuarios', (SELECT count(*) FROM public.profiles p WHERE p.secretaria_id = s.id AND COALESCE(p.ativo, true)),
    'admins', (SELECT count(*) FROM public.profiles p WHERE p.secretaria_id = s.id AND p.tipo = 'admin' AND COALESCE(p.ativo, true)),
    'viagens_mes', (SELECT count(*) FROM public.solicitacoes x WHERE x.secretaria_id = s.id
                    AND date_trunc('month', x.data_viagem) = date_trunc('month', current_date)
                    AND COALESCE(x.status, '') NOT ILIKE 'cancel%' AND COALESCE(x.status, '') NOT ILIKE 'rejeit%'),
    'liberadas', COALESCE((SELECT jsonb_agg(r.ver_secretaria_id ORDER BY r.ver_secretaria_id) FROM public.secretaria_relatorios r WHERE r.secretaria_id = s.id), '[]'::jsonb),
    'em_uso', (s.id = public.minha_secretaria()))
  FROM public.secretarias s ORDER BY s.nome;
END;
$f$;

-- Troca a secretaria em que o superadmin esta trabalhando (null = volta para a propria)
CREATE FUNCTION public.trocar_secretaria_ativa(p_id integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin troca de secretaria.'; END IF;
  IF p_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = p_id) THEN
    RAISE EXCEPTION 'Secretaria inexistente.';
  END IF;
  UPDATE public.profiles SET secretaria_ativa_id = CASE WHEN p_id = secretaria_id THEN NULL ELSE p_id END WHERE id = auth.uid();
END;
$f$;

-- Cria ou edita uma secretaria (so superadmin). Retorna o id.
CREATE FUNCTION public.salvar_secretaria(p_id integer, p_dados jsonb, p_liberadas integer[] DEFAULT NULL, p_copiar_de integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE
  v_nome text := trim(COALESCE(p_dados->>'nome', ''));
  v_sigla text := upper(trim(COALESCE(p_dados->>'sigla', '')));
  v_ativo boolean := COALESCE((p_dados->>'ativo')::boolean, true);
  v_agenda boolean := COALESCE((p_dados->>'agenda_combinada')::boolean, false);
  v_tipos text[];
  v_id integer := p_id;
  v_propria integer;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin gerencia secretarias.'; END IF;
  IF v_nome = '' THEN RAISE EXCEPTION 'Informe o nome da secretaria.'; END IF;
  IF v_sigla = '' THEN RAISE EXCEPTION 'Informe a sigla da secretaria.'; END IF;
  IF EXISTS (SELECT 1 FROM public.secretarias WHERE sigla = v_sigla AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Já existe uma secretaria com a sigla %.', v_sigla;
  END IF;
  IF EXISTS (SELECT 1 FROM public.secretarias WHERE lower(nome) = lower(v_nome) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Já existe uma secretaria com este nome.';
  END IF;

  SELECT COALESCE(array_agg(t ORDER BY t), ARRAY[]::text[]) INTO v_tipos
  FROM (SELECT DISTINCT x AS t FROM jsonb_array_elements_text(COALESCE(p_dados->'tipos_veiculo', '[]'::jsonb)) x
        WHERE x IN ('Carro','Van','Ônibus','Motocicleta')) q;
  IF array_length(v_tipos, 1) IS NULL THEN RAISE EXCEPTION 'Marque ao menos um tipo de veículo.'; END IF;

  SELECT secretaria_id INTO v_propria FROM public.profiles WHERE id = auth.uid();
  IF p_id IS NOT NULL AND p_id = v_propria AND NOT v_ativo THEN
    RAISE EXCEPTION 'Não é possível desativar a secretaria do próprio superadmin.';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.secretarias (nome, sigla, endereco, telefone, email, ativo, agenda_combinada, tipos_veiculo)
    VALUES (v_nome, v_sigla, NULLIF(trim(p_dados->>'endereco'), ''), NULLIF(trim(p_dados->>'telefone'), ''),
            NULLIF(lower(trim(p_dados->>'email')), ''), v_ativo, v_agenda, v_tipos)
    RETURNING id INTO v_id;

    IF p_copiar_de IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = p_copiar_de) THEN RAISE EXCEPTION 'Secretaria de origem inexistente.'; END IF;
      INSERT INTO public.unidades (nome, endereco, telefone, email, ativo, tipo, sigla, secretaria_id)
        SELECT nome, endereco, telefone, email, ativo, tipo, sigla, v_id FROM public.unidades WHERE secretaria_id = p_copiar_de;
      INSERT INTO public.tabelas_apoio (unidade, setor, email, secretaria_id)       -- responsavel NAO e copiado
        SELECT unidade, setor, NULL, v_id FROM public.tabelas_apoio WHERE secretaria_id = p_copiar_de;
      INSERT INTO public.locais (nome, secretaria_id)
        SELECT nome, v_id FROM public.locais WHERE secretaria_id = p_copiar_de;
    END IF;
  ELSE
    UPDATE public.secretarias SET nome = v_nome, sigla = v_sigla, endereco = NULLIF(trim(p_dados->>'endereco'), ''),
      telefone = NULLIF(trim(p_dados->>'telefone'), ''), email = NULLIF(lower(trim(p_dados->>'email')), ''),
      ativo = v_ativo, agenda_combinada = v_agenda, tipos_veiculo = v_tipos
    WHERE id = p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Secretaria inexistente.'; END IF;
  END IF;

  IF p_liberadas IS NOT NULL THEN
    DELETE FROM public.secretaria_relatorios WHERE secretaria_id = v_id;
    INSERT INTO public.secretaria_relatorios (secretaria_id, ver_secretaria_id)
      SELECT DISTINCT v_id, s.id FROM public.secretarias s WHERE s.id = ANY (p_liberadas) AND s.id <> v_id;
  END IF;
  RETURN v_id;
END;
$f$;

-- completar cadastro: o superadmin pode completar usuario de qualquer secretaria (primeiro Admin de uma nova)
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
    ver_agenda_geral, perfil_acesso_id, secretaria_id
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
    v_sec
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
    perfil_acesso_id = COALESCE(EXCLUDED.perfil_acesso_id, public.profiles.perfil_acesso_id),
    secretaria_id = CASE WHEN public.is_superadmin() THEN EXCLUDED.secretaria_id ELSE public.profiles.secretaria_id END;
END;
$f$;

-- agenda publica (ponte com o Bora La): mostra as secretarias que ligaram "Agenda combinada"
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

-- permissoes de execucao: so quem esta logado
REVOKE ALL ON FUNCTION public.minha_secretaria_info() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.listar_secretarias_resumo() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.trocar_secretaria_ativa(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.salvar_secretaria(integer, jsonb, integer[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.minha_secretaria_info() TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_secretarias_resumo() TO authenticated;
GRANT EXECUTE ON FUNCTION public.trocar_secretaria_ativa(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.salvar_secretaria(integer, jsonb, integer[], integer) TO authenticated;

-- 7. Verificacoes finais (qualquer falha desfaz tudo) -----------------------------------------
DO $$
DECLARE r record; n bigint;
BEGIN
  FOR r IN SELECT nome, definicao::bigint AS antes FROM public.migracao_01_backup WHERE tipo = 'contagem02' LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.nome) INTO n;
    IF n <> r.antes THEN
      RAISE EXCEPTION 'Contagem diferente em %: antes % e depois %. Nada foi alterado. Rode de novo.', r.nome, r.antes, n;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM public.profiles WHERE superadmin) <> 1 THEN
    RAISE EXCEPTION 'Esperava exatamente 1 superadmin. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'Existe tabela sem RLS ativado. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND policyname IN
       ('Locais visiveis','Apoio visivel','Unidades visiveis para autenticados')) THEN
    RAISE EXCEPTION 'Regra antiga de leitura ainda existe. Nada foi alterado.';
  END IF;
END $$;

-- 8. Conferencia exibida na tela ------------------------------------------------------------------
SELECT b.nome AS tabela, b.definicao::bigint AS linhas_antes,
       (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', b.nome), false, true, '')))[1]::text::bigint AS linhas_depois,
       'OK' AS situacao
FROM public.migracao_01_backup b WHERE b.tipo = 'contagem02'
UNION ALL
SELECT 'RESULTADO', NULL, NULL, 'CONFERENCIA OK'
ORDER BY 1;
