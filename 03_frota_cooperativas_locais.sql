-- ============================================================================
-- MARKCARRO - 03: FROTA, COOPERATIVAS ESPELHADAS, LOCAIS E "VER MAPA" (ETAPA 3)
-- ============================================================================
-- ANTES: backup verde (Actions > Backup Supabase) e as etapas 01 e 02 ja aplicadas.
-- COMO: Supabase > SQL Editor > New query > cole TUDO > Run. Uma unica vez.
-- TUDO OU NADA: uma unica transacao; se qualquer verificacao falhar, NADA e gravado.
-- SO ADICIONA / TROCA REGRAS: nenhum DELETE de dado, nenhum DROP de tabela/coluna.
-- Os dados de condutores (placa, modelo, capacidade) NAO sao alterados: o script confere isso.
-- RESULTADO: a ultima tela mostra a conferencia e "CONFERENCIA OK".
-- ============================================================================

-- 0. Pre-checagens -------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='secretarias' AND column_name='agenda_combinada') THEN
    RAISE EXCEPTION 'Rode primeiro o 02_secretarias.sql. Nada foi alterado.';
  END IF;
  IF to_regclass('public.veiculos') IS NOT NULL THEN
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
    INSERT INTO public.migracao_01_backup(tipo, nome, definicao) VALUES ('contagem03', t, n::text);
  END LOOP;
END $$;

-- impressao digital dos dados de condutor (nada disso pode mudar)
INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'checksum03', 'profiles',
  md5(COALESCE(string_agg(concat_ws('|', id, placa, modelo, capacidade, categoria, cooperativa_id, secretaria_id, tipo), ';' ORDER BY id), ''))
FROM public.profiles;
INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'checksum03', 'solicitacoes',
  md5(COALESCE(string_agg(concat_ws('|', id, origem, destino, condutor_ida, condutor_volta, status, data_viagem), ';' ORDER BY id), ''))
FROM public.solicitacoes;

INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'policy03', tablename || '|' || policyname,
  format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s%s%s', policyname, tablename, permissive, cmd,
         array_to_string(roles, ', '),
         CASE WHEN qual IS NOT NULL THEN ' USING (' || qual || ')' ELSE '' END,
         CASE WHEN with_check IS NOT NULL THEN ' WITH CHECK (' || with_check || ')' ELSE '' END)
FROM pg_policies WHERE schemaname = 'public';

INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'funcao03', p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname IN ('nomes_condutores_escalados','minha_secretaria_info',
  'listar_secretarias_resumo','salvar_secretaria');

-- 2. "Ver mapa": endereco nos locais e foto do endereco na solicitacao ------------------------
ALTER TABLE public.locais ADD COLUMN endereco text;
ALTER TABLE public.solicitacoes ADD COLUMN origem_mapa text;
ALTER TABLE public.solicitacoes ADD COLUMN destino_mapa text;

-- texto que o botao "Ver mapa" busca: endereco do local da lista; se o texto nao for da lista
-- ("Outro local"), o proprio texto digitado; local da lista sem endereco = nulo (sem botao)
CREATE FUNCTION public.texto_para_mapa(p_texto text, p_sec integer) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT CASE
    WHEN NULLIF(trim(p_texto), '') IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM public.locais l WHERE l.secretaria_id = p_sec AND lower(trim(l.nome)) = lower(trim(p_texto)))
      THEN (SELECT NULLIF(trim(l.endereco), '') FROM public.locais l
            WHERE l.secretaria_id = p_sec AND lower(trim(l.nome)) = lower(trim(p_texto)) LIMIT 1)
    ELSE trim(p_texto)
  END
$f$;

CREATE FUNCTION public.preencher_mapa_solicitacao() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.origem IS DISTINCT FROM OLD.origem THEN
    NEW.origem_mapa := public.texto_para_mapa(NEW.origem, NEW.secretaria_id);
  END IF;
  IF TG_OP = 'INSERT' OR NEW.destino IS DISTINCT FROM OLD.destino THEN
    NEW.destino_mapa := public.texto_para_mapa(NEW.destino, NEW.secretaria_id);
  END IF;
  RETURN NEW;
END;
$f$;
CREATE TRIGGER mc3_mapa_solicitacao BEFORE INSERT OR UPDATE OF origem, destino ON public.solicitacoes
  FOR EACH ROW EXECUTE FUNCTION public.preencher_mapa_solicitacao();

-- 3. Secretaria gestora de frota (DVTI) ------------------------------------------------------
ALTER TABLE public.secretarias ADD COLUMN gestora_frota boolean NOT NULL DEFAULT false;

-- 4. Cooperativas espelhadas entre secretarias -------------------------------------------------
CREATE TABLE public.cooperativa_secretarias (
  cooperativa_id integer NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  secretaria_id integer NOT NULL REFERENCES public.secretarias(id) ON DELETE CASCADE,
  PRIMARY KEY (cooperativa_id, secretaria_id)
);
ALTER TABLE public.cooperativa_secretarias ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mc3 Superadmin gerencia compartilhamentos" ON public.cooperativa_secretarias FOR ALL
  USING (public.is_superadmin()) WITH CHECK (public.is_superadmin());
CREATE POLICY "mc3 Secretaria ve seus compartilhamentos" ON public.cooperativa_secretarias FOR SELECT
  USING (public.pode_ver_secretaria(secretaria_id));
CREATE FUNCTION public.cooperativa_e_minha(c integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT EXISTS (SELECT 1 FROM public.cooperativas x WHERE x.id = c AND x.secretaria_id = public.minha_secretaria()) $f$;
-- a secretaria dona da cooperativa sabe que ela esta espelhada (para nao tentar editar)
CREATE POLICY "mc3 Dona ve compartilhamentos" ON public.cooperativa_secretarias FOR SELECT
  USING (public.cooperativa_e_minha(cooperativa_id));

CREATE FUNCTION public.cooperativa_compartilhada_comigo(c integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT EXISTS (SELECT 1 FROM public.cooperativa_secretarias cs WHERE cs.cooperativa_id = c AND cs.secretaria_id = public.minha_secretaria()) $f$;
CREATE FUNCTION public.cooperativa_tem_compartilhamento(c integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT EXISTS (SELECT 1 FROM public.cooperativa_secretarias cs WHERE cs.cooperativa_id = c) $f$;

DROP POLICY "mc1 Admin da secretaria gerencia" ON public.cooperativas;
DROP POLICY "mc1 Cooperativas da secretaria" ON public.cooperativas;
CREATE POLICY "mc3 Cooperativas visiveis" ON public.cooperativas FOR SELECT
  USING (auth.role() = 'authenticated' AND (public.pode_ver_secretaria(secretaria_id) OR public.cooperativa_compartilhada_comigo(id)));
-- Admin edita as cooperativas da propria secretaria; se ela e espelhada, so o superadmin edita
CREATE POLICY "mc3 Admin gerencia cooperativas proprias" ON public.cooperativas FOR ALL
  USING (public.is_admin() AND public.pode_ver_secretaria(secretaria_id)
         AND (public.is_superadmin() OR NOT public.cooperativa_tem_compartilhamento(id)))
  WITH CHECK (public.is_admin() AND public.pode_ver_secretaria(secretaria_id));

CREATE FUNCTION public.compartilhar_cooperativa(p_coop integer, p_secs integer[]) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v_dono integer; r record;
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin espelha cooperativas.'; END IF;
  SELECT secretaria_id INTO v_dono FROM public.cooperativas WHERE id = p_coop;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cooperativa inexistente.'; END IF;
  FOR r IN SELECT cs.secretaria_id, s.sigla, (SELECT count(*) FROM public.profiles p WHERE p.cooperativa_id = p_coop AND p.secretaria_id = cs.secretaria_id) AS n
           FROM public.cooperativa_secretarias cs JOIN public.secretarias s ON s.id = cs.secretaria_id
           WHERE cs.cooperativa_id = p_coop AND NOT (cs.secretaria_id = ANY (COALESCE(p_secs, ARRAY[]::integer[]))) LOOP
    IF r.n > 0 THEN
      RAISE EXCEPTION 'A secretaria % ainda tem % condutor(es) vinculado(s) a esta cooperativa. Desvincule antes de retirar.', r.sigla, r.n;
    END IF;
  END LOOP;
  DELETE FROM public.cooperativa_secretarias WHERE cooperativa_id = p_coop;
  INSERT INTO public.cooperativa_secretarias (cooperativa_id, secretaria_id)
    SELECT DISTINCT p_coop, s.id FROM public.secretarias s WHERE s.id = ANY (COALESCE(p_secs, ARRAY[]::integer[])) AND s.id <> v_dono;
END;
$f$;

CREATE FUNCTION public.listar_cooperativas_compartilhamento() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin acessa o espelhamento.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object('id', c.id, 'nome', c.nome, 'secretaria_id', c.secretaria_id,
    'secretaria_sigla', (SELECT sigla FROM public.secretarias s WHERE s.id = c.secretaria_id),
    'compartilhadas', COALESCE((SELECT jsonb_agg(cs.secretaria_id ORDER BY cs.secretaria_id) FROM public.cooperativa_secretarias cs WHERE cs.cooperativa_id = c.id), '[]'::jsonb),
    'veiculos', (SELECT count(*) FROM public.veiculos v WHERE v.cooperativa_id = c.id))
  FROM public.cooperativas c ORDER BY c.nome;
END;
$f$;

-- "hoje" no horario de Brasilia (o banco roda em UTC; depois das 21h o dia dele ja virou)
CREATE FUNCTION public.hoje_br() RETURNS date LANGUAGE sql STABLE SET search_path TO 'public' AS
$f$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $f$;

-- 5. Veiculos ---------------------------------------------------------------------------------
CREATE TABLE public.veiculos (
  id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  placa text NOT NULL,
  modelo text,
  tipo text NOT NULL DEFAULT 'Carro' CHECK (tipo IN ('Carro','Van','Ônibus','Motocicleta')),
  capacidade integer,
  cooperativa_id integer REFERENCES public.cooperativas(id) ON DELETE SET NULL,
  secretaria_id integer REFERENCES public.secretarias(id),        -- nulo = ainda sem secretaria
  gestora_id integer REFERENCES public.secretarias(id),           -- quem cadastrou/distribui (DVTI)
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX veiculos_placa_key ON public.veiculos (upper(replace(trim(placa), '-', '')));
CREATE INDEX idx_veiculos_secretaria ON public.veiculos (secretaria_id);
ALTER TABLE public.veiculos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ADD COLUMN veiculo_id integer REFERENCES public.veiculos(id) ON DELETE SET NULL;
CREATE INDEX idx_profiles_veiculo ON public.profiles (veiculo_id);

CREATE FUNCTION public.eh_gestora_frota() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.is_admin() AND EXISTS (SELECT 1 FROM public.secretarias s WHERE s.id = public.minha_secretaria() AND s.gestora_frota AND s.ativo) $f$;
CREATE FUNCTION public.pode_gerir_frota() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT public.is_superadmin() OR public.eh_gestora_frota() $f$;

CREATE POLICY "mc3 Veiculos visiveis" ON public.veiculos FOR SELECT
  USING (auth.role() = 'authenticated' AND (
         public.pode_ver_secretaria(secretaria_id)
         OR (secretaria_id IS NULL AND public.is_superadmin())
         OR (public.eh_gestora_frota() AND gestora_id = public.minha_secretaria())));

-- o condutor herda placa/modelo/capacidade do veiculo escolhido
CREATE FUNCTION public.sincronizar_veiculo_condutor() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v record;
BEGIN
  IF NEW.veiculo_id IS NOT NULL THEN
    SELECT * INTO v FROM public.veiculos WHERE id = NEW.veiculo_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Veículo inexistente.'; END IF;
    IF auth.uid() IS NOT NULL AND v.secretaria_id IS DISTINCT FROM NEW.secretaria_id THEN
      RAISE EXCEPTION 'Este veículo não pertence à secretaria do condutor.';
    END IF;
    NEW.placa := v.placa; NEW.modelo := v.modelo; NEW.capacidade := v.capacidade;
  END IF;
  RETURN NEW;
END;
$f$;
CREATE TRIGGER mc3_sincronizar_veiculo BEFORE INSERT OR UPDATE OF veiculo_id ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sincronizar_veiculo_condutor();

CREATE FUNCTION public.propagar_veiculo_condutores() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  UPDATE public.profiles SET placa = NEW.placa, modelo = NEW.modelo, capacidade = NEW.capacidade WHERE veiculo_id = NEW.id;
  RETURN NEW;
END;
$f$;
CREATE TRIGGER mc3_propagar_veiculo AFTER UPDATE OF placa, modelo, capacidade ON public.veiculos
  FOR EACH ROW EXECUTE FUNCTION public.propagar_veiculo_condutores();

-- migracao: um veiculo para cada placa usada hoje pelos condutores (dados do condutor ficam como estao)
INSERT INTO public.veiculos (placa, modelo, tipo, capacidade, cooperativa_id, secretaria_id)
SELECT DISTINCT ON (chave) upper(trim(placa)), modelo,
       CASE WHEN cap >= 25 THEN 'Ônibus' WHEN cap >= 9 THEN 'Van' ELSE 'Carro' END,
       cap, cooperativa_id, secretaria_id
FROM (SELECT p.*, upper(replace(trim(p.placa), '-', '')) AS chave,
             NULLIF(regexp_replace(COALESCE(p.capacidade::text, ''), '\D', '', 'g'), '')::integer AS cap
      FROM public.profiles p WHERE p.tipo = 'condutor' AND NULLIF(trim(p.placa), '') IS NOT NULL) q
ORDER BY chave, created_at;

ALTER TABLE public.profiles DISABLE TRIGGER mc3_sincronizar_veiculo;
UPDATE public.profiles p SET veiculo_id = v.id FROM public.veiculos v
 WHERE p.tipo = 'condutor' AND NULLIF(trim(p.placa), '') IS NOT NULL
   AND upper(replace(trim(p.placa), '-', '')) = upper(replace(trim(v.placa), '-', ''));
ALTER TABLE public.profiles ENABLE TRIGGER mc3_sincronizar_veiculo;

CREATE FUNCTION public.salvar_veiculo(p_id integer, p_dados jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE
  v_placa text := upper(trim(COALESCE(p_dados->>'placa', '')));
  v_tipo text := COALESCE(NULLIF(p_dados->>'tipo', ''), 'Carro');
  v_cap integer := NULLIF(regexp_replace(COALESCE(p_dados->>'capacidade', ''), '\D', '', 'g'), '')::integer;
  v_coop integer := NULLIF(p_dados->>'cooperativa_id', '')::integer;
  v_sec integer := NULLIF(p_dados->>'secretaria_id', '')::integer;
  v_ativo boolean := COALESCE((p_dados->>'ativo')::boolean, true);
  v_gest integer;
  v_id integer := p_id;
  v_atual record;
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão para gerir veículos.'; END IF;
  IF v_placa = '' THEN RAISE EXCEPTION 'Informe a placa.'; END IF;
  IF v_tipo NOT IN ('Carro','Van','Ônibus','Motocicleta') THEN RAISE EXCEPTION 'Tipo de veículo inválido.'; END IF;
  IF EXISTS (SELECT 1 FROM public.veiculos WHERE upper(replace(trim(placa), '-', '')) = upper(replace(v_placa, '-', '')) AND id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'Já existe um veículo com a placa %.', v_placa;
  END IF;

  IF p_id IS NULL THEN
    IF public.eh_gestora_frota() THEN v_gest := public.minha_secretaria();
    ELSE SELECT id INTO v_gest FROM public.secretarias WHERE gestora_frota AND ativo ORDER BY id LIMIT 1; END IF;
    IF v_sec IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = v_sec AND ativo AND v_tipo = ANY (tipos_veiculo)) THEN
        RAISE EXCEPTION 'Esta secretaria não está ativa ou não usa o tipo de veículo %.', v_tipo;
      END IF;
    END IF;
    INSERT INTO public.veiculos (placa, modelo, tipo, capacidade, cooperativa_id, secretaria_id, gestora_id, ativo)
    VALUES (v_placa, NULLIF(trim(p_dados->>'modelo'), ''), v_tipo, v_cap, v_coop, v_sec, v_gest, v_ativo) RETURNING id INTO v_id;
  ELSE
    SELECT * INTO v_atual FROM public.veiculos WHERE id = p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Veículo inexistente.'; END IF;
    IF NOT public.is_superadmin() AND v_atual.gestora_id IS DISTINCT FROM public.minha_secretaria() THEN
      RAISE EXCEPTION 'Este veículo pertence a outra gestora.';
    END IF;
    IF v_atual.secretaria_id IS NOT NULL AND v_tipo <> v_atual.tipo
       AND NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = v_atual.secretaria_id AND v_tipo = ANY (tipos_veiculo)) THEN
      RAISE EXCEPTION 'A secretaria do veículo não usa o tipo %.', v_tipo;
    END IF;
    UPDATE public.veiculos SET placa = v_placa, modelo = NULLIF(trim(p_dados->>'modelo'), ''), tipo = v_tipo,
      capacidade = v_cap, cooperativa_id = v_coop, ativo = v_ativo WHERE id = p_id;
  END IF;
  RETURN v_id;
END;
$f$;

-- atrela (ou muda de secretaria / devolve ao "sem secretaria" quando p_sec e nulo) varios veiculos
CREATE FUNCTION public.mover_veiculos(p_ids integer[], p_sec integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE v record; n integer := 0; viagens integer; datas text; tipos text[]; sigla text;
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão para distribuir veículos.'; END IF;
  IF p_sec IS NOT NULL THEN
    SELECT tipos_veiculo, s.sigla INTO tipos, sigla FROM public.secretarias s WHERE s.id = p_sec AND s.ativo;
    IF NOT FOUND THEN RAISE EXCEPTION 'Secretaria inexistente ou desativada.'; END IF;
  END IF;
  FOR v IN SELECT * FROM public.veiculos WHERE id = ANY (COALESCE(p_ids, ARRAY[]::integer[])) ORDER BY placa LOOP
    IF NOT public.is_superadmin() AND v.gestora_id IS DISTINCT FROM public.minha_secretaria() THEN
      RAISE EXCEPTION 'O veículo % pertence a outra gestora.', v.placa;
    END IF;
    IF v.secretaria_id IS NOT DISTINCT FROM p_sec THEN CONTINUE; END IF;
    IF p_sec IS NOT NULL AND NOT (v.tipo = ANY (tipos)) THEN
      RAISE EXCEPTION 'A secretaria % não usa o tipo % (veículo %).', sigla, v.tipo, v.placa;
    END IF;
    SELECT count(*), string_agg(DISTINCT to_char(s.data_viagem, 'DD/MM'), ', ') INTO viagens, datas
    FROM public.solicitacoes s JOIN public.profiles p ON p.veiculo_id = v.id
    WHERE (lower(trim(s.condutor_ida)) = lower(trim(p.email)) OR lower(trim(s.condutor_volta)) = lower(trim(p.email)))
      AND s.data_viagem >= public.hoje_br()
      AND COALESCE(s.status, '') NOT ILIKE 'cancel%' AND COALESCE(s.status, '') NOT ILIKE 'rejeit%';
    IF viagens > 0 THEN
      RAISE EXCEPTION 'O veículo % tem % viagem(ns) futura(s) (%). A secretaria atual precisa remanejar essas viagens antes.', v.placa, viagens, datas;
    END IF;
    UPDATE public.profiles SET veiculo_id = NULL, placa = NULL, modelo = NULL, capacidade = NULL WHERE veiculo_id = v.id;
    UPDATE public.veiculos SET secretaria_id = p_sec WHERE id = v.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$f$;

-- 6. Designacao temporaria de condutores ------------------------------------------------------------
CREATE TABLE public.designacoes_condutor (
  id integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  condutor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  secretaria_origem_id integer NOT NULL REFERENCES public.secretarias(id),
  secretaria_destino_id integer NOT NULL REFERENCES public.secretarias(id),
  veiculo_id integer REFERENCES public.veiculos(id) ON DELETE SET NULL,
  data_inicio date NOT NULL,
  data_fim date NOT NULL,
  cancelada boolean NOT NULL DEFAULT false,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (data_fim >= data_inicio),
  CHECK (secretaria_origem_id <> secretaria_destino_id)
);
CREATE INDEX idx_designacoes_condutor ON public.designacoes_condutor (condutor_id);
CREATE INDEX idx_designacoes_destino ON public.designacoes_condutor (secretaria_destino_id);
ALTER TABLE public.designacoes_condutor ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mc3 Designacoes visiveis" ON public.designacoes_condutor FOR SELECT
  USING (auth.role() = 'authenticated' AND (condutor_id = auth.uid()
         OR public.pode_ver_secretaria(secretaria_destino_id) OR public.pode_ver_secretaria(secretaria_origem_id)));

CREATE FUNCTION public.condutor_designado_para_minha(p_condutor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT EXISTS (SELECT 1 FROM public.designacoes_condutor d WHERE d.condutor_id = p_condutor AND NOT d.cancelada
                   AND d.secretaria_destino_id = public.minha_secretaria()) $f$;

-- so enquanto a designacao vale (hoje ou no futuro); o nome nas viagens antigas continua vindo de nomes_condutores_escalados
CREATE FUNCTION public.condutor_designado_vigente(p_condutor uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT EXISTS (SELECT 1 FROM public.designacoes_condutor d WHERE d.condutor_id = p_condutor AND NOT d.cancelada
                   AND d.data_fim >= public.hoje_br() AND d.secretaria_destino_id = public.minha_secretaria()) $f$;

CREATE POLICY "mc3 Condutor designado visivel" ON public.profiles FOR SELECT
  USING (tipo = 'condutor' AND auth.role() = 'authenticated' AND public.condutor_designado_vigente(id));

CREATE FUNCTION public.designar_condutor(p_condutor uuid, p_destino integer, p_inicio date, p_fim date, p_veiculo integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE c record; v_id integer;
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão para designar condutores.'; END IF;
  SELECT * INTO c FROM public.profiles WHERE id = p_condutor AND tipo = 'condutor' AND COALESCE(ativo, true);
  IF NOT FOUND THEN RAISE EXCEPTION 'Condutor inexistente ou inativo.'; END IF;
  IF NOT public.pode_ver_secretaria(c.secretaria_id) THEN RAISE EXCEPTION 'Este condutor é de outra secretaria.'; END IF;
  IF p_destino IS NULL OR p_destino = c.secretaria_id THEN RAISE EXCEPTION 'Escolha uma secretaria diferente da do condutor.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.secretarias WHERE id = p_destino AND ativo) THEN RAISE EXCEPTION 'Secretaria inexistente ou desativada.'; END IF;
  IF p_inicio IS NULL OR p_fim IS NULL OR p_fim < p_inicio THEN RAISE EXCEPTION 'Informe o período (a data final não pode ser anterior à inicial).'; END IF;
  IF p_inicio < public.hoje_br() THEN RAISE EXCEPTION 'A designação não pode começar no passado.'; END IF;
  IF EXISTS (SELECT 1 FROM public.designacoes_condutor d WHERE d.condutor_id = p_condutor AND NOT d.cancelada
             AND daterange(d.data_inicio, d.data_fim, '[]') && daterange(p_inicio, p_fim, '[]')) THEN
    RAISE EXCEPTION 'Este condutor já tem designação nesse período.';
  END IF;
  INSERT INTO public.designacoes_condutor (condutor_id, secretaria_origem_id, secretaria_destino_id, veiculo_id, data_inicio, data_fim, criado_por)
  VALUES (p_condutor, c.secretaria_id, p_destino, p_veiculo, p_inicio, p_fim, auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END;
$f$;

CREATE FUNCTION public.cancelar_designacao(p_id integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE d record;
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão para designar condutores.'; END IF;
  SELECT * INTO d FROM public.designacoes_condutor WHERE id = p_id;
  IF NOT FOUND OR NOT public.pode_ver_secretaria(d.secretaria_origem_id) THEN RAISE EXCEPTION 'Designação inexistente.'; END IF;
  IF d.data_fim < public.hoje_br() THEN RAISE EXCEPTION 'Designação já encerrada.'; END IF;
  UPDATE public.designacoes_condutor SET cancelada = true WHERE id = p_id;
END;
$f$;

CREATE FUNCTION public.listar_designacoes() RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT jsonb_build_object('id', d.id, 'condutor_id', d.condutor_id, 'condutor_nome', p.nome, 'condutor_email', p.email,
    'origem_id', d.secretaria_origem_id, 'origem_sigla', so.sigla, 'destino_id', d.secretaria_destino_id, 'destino_sigla', sd.sigla,
    'veiculo_placa', v.placa, 'data_inicio', d.data_inicio, 'data_fim', d.data_fim, 'cancelada', d.cancelada,
    'situacao', CASE WHEN d.cancelada THEN 'Cancelada' WHEN d.data_fim < public.hoje_br() THEN 'Encerrada'
                     WHEN d.data_inicio > public.hoje_br() THEN 'Futura' ELSE 'Ativa' END)
  FROM public.designacoes_condutor d
  JOIN public.profiles p ON p.id = d.condutor_id
  JOIN public.secretarias so ON so.id = d.secretaria_origem_id
  JOIN public.secretarias sd ON sd.id = d.secretaria_destino_id
  LEFT JOIN public.veiculos v ON v.id = d.veiculo_id
  WHERE d.condutor_id = auth.uid() OR public.pode_ver_secretaria(d.secretaria_destino_id) OR public.pode_ver_secretaria(d.secretaria_origem_id)
  ORDER BY d.data_inicio DESC, d.id DESC
$f$;

-- condutor de outra secretaria so entra numa viagem dentro do periodo designado
CREATE FUNCTION public.validar_condutor_designado() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE em text; p record;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.condutor_ida IS NOT DISTINCT FROM OLD.condutor_ida
     AND NEW.condutor_volta IS NOT DISTINCT FROM OLD.condutor_volta AND NEW.data_viagem IS NOT DISTINCT FROM OLD.data_viagem THEN
    RETURN NEW;
  END IF;
  FOREACH em IN ARRAY ARRAY[NEW.condutor_ida, NEW.condutor_volta] LOOP
    CONTINUE WHEN NULLIF(trim(em), '') IS NULL;
    SELECT id, secretaria_id INTO p FROM public.profiles WHERE lower(trim(email)) = lower(trim(em)) AND tipo = 'condutor' LIMIT 1;
    CONTINUE WHEN NOT FOUND OR p.secretaria_id = NEW.secretaria_id;
    IF NOT EXISTS (SELECT 1 FROM public.designacoes_condutor d WHERE d.condutor_id = p.id AND NOT d.cancelada
                   AND d.secretaria_destino_id = NEW.secretaria_id AND NEW.data_viagem BETWEEN d.data_inicio AND d.data_fim) THEN
      RAISE EXCEPTION 'O condutor % não pertence a esta secretaria nem está designado para a data da viagem.', em;
    END IF;
  END LOOP;
  RETURN NEW;
END;
$f$;
CREATE TRIGGER mc3_validar_condutor BEFORE INSERT OR UPDATE OF condutor_ida, condutor_volta, data_viagem ON public.solicitacoes
  FOR EACH ROW EXECUTE FUNCTION public.validar_condutor_designado();

CREATE OR REPLACE FUNCTION public.nomes_condutores_escalados() RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT jsonb_build_object('email', p.email, 'nome', p.nome, 'telefone', p.telefone,
                            'placa', p.placa, 'capacidade', p.capacidade, 'categoria', p.categoria)
  FROM profiles p
  WHERE (public.pode_ver_secretaria(p.secretaria_id) OR public.condutor_designado_para_minha(p.id))
    AND lower(trim(p.email)) IN (
      SELECT lower(trim(condutor_ida)) FROM solicitacoes WHERE condutor_ida IS NOT NULL
      UNION
      SELECT lower(trim(condutor_volta)) FROM solicitacoes WHERE condutor_volta IS NOT NULL
    );
$f$;

-- 7. Telas da gestora de frota (DVTI): lista de veiculos e base do relatorio de KM -----------------------
-- Lista de veiculos que a gestora (ou o superadmin) administra, com secretaria e cooperativa por extenso.
-- Nao traz nomes de pessoas: so a quantidade de condutores ligados a cada veiculo.
CREATE FUNCTION public.listar_frota_gestao() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object('id', v.id, 'placa', v.placa, 'modelo', v.modelo, 'tipo', v.tipo, 'capacidade', v.capacidade,
    'cooperativa_id', v.cooperativa_id, 'cooperativa_nome', c.nome, 'secretaria_id', v.secretaria_id, 'secretaria_sigla', s.sigla,
    'ativo', v.ativo, 'condutores', (SELECT count(*) FROM public.profiles p WHERE p.veiculo_id = v.id))
  FROM public.veiculos v
  LEFT JOIN public.cooperativas c ON c.id = v.cooperativa_id
  LEFT JOIN public.secretarias s ON s.id = v.secretaria_id
  WHERE public.is_superadmin() OR v.gestora_id = public.minha_secretaria()
  ORDER BY v.placa;
END;
$f$;

-- Secretarias que a gestora (ou o superadmin) pode escolher como destino de veiculos e designacoes
CREATE FUNCTION public.listar_secretarias_destino() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object('id', s.id, 'sigla', s.sigla, 'nome', s.nome, 'tipos_veiculo', to_jsonb(s.tipos_veiculo), 'gestora_frota', s.gestora_frota)
  FROM public.secretarias s WHERE s.ativo ORDER BY s.sigla;
END;
$f$;

-- Base para somar o KM (que fica no Bora La) por secretaria e por veiculo: quem dirige qual veiculo,
-- designacoes e secretarias. Sem nomes de pessoas.
CREATE FUNCTION public.frota_base_km() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  RETURN jsonb_build_object(
    'condutores', COALESCE((SELECT jsonb_agg(jsonb_build_object('email', lower(trim(p.email)), 'secretaria_id', p.secretaria_id,
        'veiculo_id', p.veiculo_id, 'placa', COALESCE(v.placa, p.placa)))
      FROM public.profiles p LEFT JOIN public.veiculos v ON v.id = p.veiculo_id WHERE p.tipo = 'condutor'), '[]'::jsonb),
    'designacoes', COALESCE((SELECT jsonb_agg(jsonb_build_object('email', lower(trim(p.email)), 'destino_id', d.secretaria_destino_id,
        'veiculo_id', d.veiculo_id, 'placa', v.placa, 'data_inicio', d.data_inicio, 'data_fim', d.data_fim))
      FROM public.designacoes_condutor d JOIN public.profiles p ON p.id = d.condutor_id
      LEFT JOIN public.veiculos v ON v.id = d.veiculo_id WHERE NOT d.cancelada), '[]'::jsonb),
    'secretarias', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'sigla', s.sigla, 'nome', s.nome) ORDER BY s.sigla) FROM public.secretarias s), '[]'::jsonb),
    'veiculos', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'placa', v.placa, 'modelo', v.modelo, 'secretaria_id', v.secretaria_id)) FROM public.veiculos v), '[]'::jsonb));
END;
$f$;

-- 8. Funcoes da etapa 2 que ganham a opcao "gestora de frota" --------------------------------------------
CREATE OR REPLACE FUNCTION public.minha_secretaria_info() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'sigla', s.sigla, 'endereco', s.endereco, 'telefone', s.telefone, 'email', s.email,
    'ativo', s.ativo, 'gestora_frota', s.gestora_frota, 'agenda_combinada', s.agenda_combinada, 'tipos_veiculo', to_jsonb(s.tipos_veiculo),
    'superadmin', (p.superadmin AND p.tipo = 'admin'), 'secretaria_propria_id', p.secretaria_id)
  FROM public.profiles p
  JOIN public.secretarias s ON s.id = CASE WHEN p.superadmin AND p.tipo = 'admin' AND p.secretaria_ativa_id IS NOT NULL
                                           THEN p.secretaria_ativa_id ELSE p.secretaria_id END
  WHERE p.id = auth.uid()
$f$;

CREATE OR REPLACE FUNCTION public.listar_secretarias_resumo() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin acessa as secretarias.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object(
    'id', s.id, 'nome', s.nome, 'sigla', s.sigla, 'endereco', s.endereco, 'telefone', s.telefone, 'email', s.email,
    'ativo', s.ativo, 'gestora_frota', s.gestora_frota, 'veiculos', (SELECT count(*) FROM public.veiculos v WHERE v.secretaria_id = s.id), 'agenda_combinada', s.agenda_combinada, 'tipos_veiculo', to_jsonb(s.tipos_veiculo),
    'usuarios', (SELECT count(*) FROM public.profiles p WHERE p.secretaria_id = s.id AND COALESCE(p.ativo, true)),
    'admins', (SELECT count(*) FROM public.profiles p WHERE p.secretaria_id = s.id AND p.tipo = 'admin' AND COALESCE(p.ativo, true)),
    'viagens_mes', (SELECT count(*) FROM public.solicitacoes x WHERE x.secretaria_id = s.id
                    AND date_trunc('month', x.data_viagem) = date_trunc('month', public.hoje_br())
                    AND COALESCE(x.status, '') NOT ILIKE 'cancel%' AND COALESCE(x.status, '') NOT ILIKE 'rejeit%'),
    'liberadas', COALESCE((SELECT jsonb_agg(r.ver_secretaria_id ORDER BY r.ver_secretaria_id) FROM public.secretaria_relatorios r WHERE r.secretaria_id = s.id), '[]'::jsonb),
    'em_uso', (s.id = public.minha_secretaria()))
  FROM public.secretarias s ORDER BY s.nome;
END;
$f$;

CREATE OR REPLACE FUNCTION public.salvar_secretaria(p_id integer, p_dados jsonb, p_liberadas integer[] DEFAULT NULL, p_copiar_de integer DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE
  v_nome text := trim(COALESCE(p_dados->>'nome', ''));
  v_sigla text := upper(trim(COALESCE(p_dados->>'sigla', '')));
  v_ativo boolean := COALESCE((p_dados->>'ativo')::boolean, true);
  v_agenda boolean := COALESCE((p_dados->>'agenda_combinada')::boolean, false);
  v_gestora boolean := COALESCE((p_dados->>'gestora_frota')::boolean, false);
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
    INSERT INTO public.secretarias (nome, sigla, endereco, telefone, email, ativo, agenda_combinada, tipos_veiculo, gestora_frota)
    VALUES (v_nome, v_sigla, NULLIF(trim(p_dados->>'endereco'), ''), NULLIF(trim(p_dados->>'telefone'), ''),
            NULLIF(lower(trim(p_dados->>'email')), ''), v_ativo, v_agenda, v_tipos, v_gestora)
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
      ativo = v_ativo, agenda_combinada = v_agenda, tipos_veiculo = v_tipos, gestora_frota = v_gestora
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

-- 9. Permissoes de execucao: so quem esta logado -----------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'compartilhar_cooperativa(integer,integer[])','listar_cooperativas_compartilhamento()','salvar_veiculo(integer,jsonb)',
    'mover_veiculos(integer[],integer)','designar_condutor(uuid,integer,date,date,integer)','cancelar_designacao(integer)',
    'listar_designacoes()','listar_frota_gestao()','listar_secretarias_destino()','frota_base_km()','minha_secretaria_info()','listar_secretarias_resumo()',
    'salvar_secretaria(integer,jsonb,integer[],integer)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- 10. Verificacoes finais (qualquer falha desfaz tudo) -----------------------------------------------------------
DO $$
DECLARE r record; n bigint; novo text;
BEGIN
  FOR r IN SELECT nome, definicao::bigint AS antes FROM public.migracao_01_backup WHERE tipo = 'contagem03' LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.nome) INTO n;
    IF n <> r.antes THEN
      RAISE EXCEPTION 'Contagem diferente em %: antes % e depois %. Nada foi alterado. Rode de novo.', r.nome, r.antes, n;
    END IF;
  END LOOP;
  SELECT md5(COALESCE(string_agg(concat_ws('|', id, placa, modelo, capacidade, categoria, cooperativa_id, secretaria_id, tipo), ';' ORDER BY id), '')) INTO novo FROM public.profiles;
  IF novo <> (SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'checksum03' AND nome = 'profiles') THEN
    RAISE EXCEPTION 'Dados de condutores mudaram. Nada foi alterado.';
  END IF;
  SELECT md5(COALESCE(string_agg(concat_ws('|', id, origem, destino, condutor_ida, condutor_volta, status, data_viagem), ';' ORDER BY id), '')) INTO novo FROM public.solicitacoes;
  IF novo <> (SELECT definicao FROM public.migracao_01_backup WHERE tipo = 'checksum03' AND nome = 'solicitacoes') THEN
    RAISE EXCEPTION 'Dados de solicitacoes mudaram. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE tipo = 'condutor' AND NULLIF(trim(placa), '') IS NOT NULL AND veiculo_id IS NULL) THEN
    RAISE EXCEPTION 'Condutor com placa ficou sem veiculo vinculado. Nada foi alterado.';
  END IF;
  IF (SELECT count(*) FROM public.profiles WHERE superadmin) <> 1 THEN
    RAISE EXCEPTION 'Esperava exatamente 1 superadmin. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity) THEN
    RAISE EXCEPTION 'Existe tabela sem RLS ativado. Nada foi alterado.';
  END IF;
END $$;

-- 11. Conferencia exibida na tela ---------------------------------------------------------------------------------------
SELECT b.nome AS tabela, b.definicao::bigint AS linhas_antes,
       (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', b.nome), false, true, '')))[1]::text::bigint AS linhas_depois,
       'OK' AS situacao
FROM public.migracao_01_backup b WHERE b.tipo = 'contagem03'
UNION ALL SELECT 'veiculos criados', NULL, (SELECT count(*) FROM public.veiculos), 'OK'
UNION ALL SELECT 'condutores ligados a veiculo', NULL, (SELECT count(*) FROM public.profiles WHERE veiculo_id IS NOT NULL), 'OK'
UNION ALL SELECT 'RESULTADO', NULL, NULL, 'CONFERENCIA OK'
ORDER BY 1;
