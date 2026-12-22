-- ============================================================================
-- MARKCARRO - ETAPA 18: privacidade e LGPD (base)
-- Rode DEPOIS do 15 (e do 17). Seguro rodar mais de uma vez. Volta: 18_reverter.sql
--
--  * Politica de privacidade: versao e dados do controlador/encarregado ficam em mc18_config
--    (quem edita: superadmin, na tela Privacidade). Leitura publica so do necessario (privacidade_info).
--  * Ciencia da politica gravada no perfil (versao e data).
--  * Meus dados, baixar meus dados, pedidos do titular (acesso, correcao, outro) e exclusao de conta.
--  * Telefone do setor (tabelas_apoio.telefone) para o card da viagem quando a pessoa foi removida.
--  * Agenda publica do Bora La passa a devolver o telefone do SETOR (dado institucional) no lugar do
--    telefone da pessoa.
-- As tabelas novas nao tem acesso direto (RLS sem politicas): tudo passa por funcoes que checam quem chama.
-- ============================================================================
BEGIN;

-- ---------------------------------------------------------------------------------------------------------
-- Colunas
-- ---------------------------------------------------------------------------------------------------------
ALTER TABLE public.profiles     ADD COLUMN IF NOT EXISTS privacidade_versao    integer;
ALTER TABLE public.profiles     ADD COLUMN IF NOT EXISTS privacidade_ciente_em timestamptz;
ALTER TABLE public.profiles     ADD COLUMN IF NOT EXISTS anonimizado_em        timestamptz;
ALTER TABLE public.tabelas_apoio ADD COLUMN IF NOT EXISTS telefone             text;

-- ---------------------------------------------------------------------------------------------------------
-- Configuracao (so por funcao)
-- ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mc18_config (chave text PRIMARY KEY, valor text NOT NULL DEFAULT '');
ALTER TABLE public.mc18_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mc18_config FROM anon, authenticated;
INSERT INTO public.mc18_config (chave, valor) VALUES
  ('versao_politica', '1'),
  ('controlador', 'Secretaria Municipal de Educação de Nova Lima'),
  ('encarregado_nome', ''),
  ('encarregado_email', ''),
  ('encarregado_telefone', ''),
  ('guarda_solicitacoes_anos', '5'),
  ('guarda_avaliacoes_anos', '2'),
  ('guarda_notificacoes_dias', '90'),
  ('guarda_contas_anos', '2')
ON CONFLICT (chave) DO NOTHING;

-- Dados que a politica exibe (aberta sem login)
CREATE OR REPLACE FUNCTION public.privacidade_info() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT COALESCE(jsonb_object_agg(chave, valor), '{}'::jsonb) FROM public.mc18_config $f$;
REVOKE ALL ON FUNCTION public.privacidade_info() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.privacidade_info() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_privacidade_salvar(p_dados jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE k text; v text; permitidas text[] := ARRAY['versao_politica','controlador','encarregado_nome','encarregado_email','encarregado_telefone',
  'guarda_solicitacoes_anos','guarda_avaliacoes_anos','guarda_notificacoes_dias','guarda_contas_anos'];
BEGIN
  IF NOT public.is_superadmin() THEN RAISE EXCEPTION 'Apenas o superadmin altera os dados de privacidade.'; END IF;
  FOR k, v IN SELECT key, btrim(value) FROM jsonb_each_text(COALESCE(p_dados, '{}'::jsonb)) LOOP
    CONTINUE WHEN NOT (k = ANY (permitidas));
    IF char_length(v) > 300 THEN RAISE EXCEPTION 'Texto longo demais em %.', k; END IF;
    IF k LIKE 'guarda\_%' OR k = 'versao_politica' THEN
      IF v !~ '^[0-9]{1,4}$' OR v::int < 1 THEN RAISE EXCEPTION 'Informe um número inteiro maior que zero em %.', k; END IF;
    END IF;
    IF k = 'encarregado_email' AND v <> '' AND v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'E-mail do encarregado inválido.'; END IF;
    INSERT INTO public.mc18_config (chave, valor) VALUES (k, v) ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor;
  END LOOP;
  RETURN public.privacidade_info();
END; $f$;

-- ---------------------------------------------------------------------------------------------------------
-- Ciencia da politica
-- ---------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_ciencia_privacidade(p_versao integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE atual integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre no sistema para continuar.'; END IF;
  SELECT valor::int INTO atual FROM public.mc18_config WHERE chave = 'versao_politica';
  IF p_versao IS DISTINCT FROM atual THEN RAISE EXCEPTION 'A política mudou. Leia a versão atual.'; END IF;
  UPDATE public.profiles SET privacidade_versao = p_versao, privacidade_ciente_em = now() WHERE id = auth.uid();
END; $f$;

-- Liga/desliga as travas de colunas do perfil (ativo, e-mail) durante operacoes de privacidade.
-- Tudo na mesma transacao: nenhuma outra sessao ve a trava desligada.
CREATE OR REPLACE FUNCTION public.mc18_travas(p_ligar boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['trg_proteger_colunas_privilegiadas_profiles', 'mc13_proteger_email_profiles'] LOOP
    BEGIN
      IF p_ligar THEN EXECUTE format('ALTER TABLE public.profiles ENABLE TRIGGER %I', t);
      ELSE EXECUTE format('ALTER TABLE public.profiles DISABLE TRIGGER %I', t); END IF;
    EXCEPTION WHEN undefined_object THEN NULL;
    END;
  END LOOP;
END; $f$;
REVOKE ALL ON FUNCTION public.mc18_travas(boolean) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Pedidos do titular
-- ---------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pedidos_titular (
  id             bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  user_id        uuid NOT NULL,
  email          text NOT NULL,
  nome           text,
  secretaria_id  integer,
  tipo           text NOT NULL CHECK (tipo IN ('acesso', 'correcao', 'exclusao', 'outro')),
  detalhe        text,
  opcao_viagens  text CHECK (opcao_viagens IS NULL OR opcao_viagens IN ('cancelar', 'aguardar')),
  status         text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'atendido', 'recusado')),
  automatico     boolean NOT NULL DEFAULT false,
  criado_em      timestamptz NOT NULL DEFAULT now(),
  prazo_em       timestamptz NOT NULL DEFAULT (now() + interval '15 days'),
  decidido_por   uuid,
  decidido_em    timestamptz,
  resposta       text
);
CREATE INDEX IF NOT EXISTS idx_pedidos_titular_status ON public.pedidos_titular (status, prazo_em);
CREATE INDEX IF NOT EXISTS idx_pedidos_titular_user ON public.pedidos_titular (user_id, criado_em);
ALTER TABLE public.pedidos_titular ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pedidos_titular FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.mc18_avisar_admins(p_sec integer, p_msg text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE r record;
BEGIN
  FOR r IN SELECT email FROM public.profiles WHERE tipo = 'admin' AND COALESCE(ativo, true) AND secretaria_id IS NOT DISTINCT FROM p_sec LOOP
    PERFORM public.mc15_notificar(r.email, 'privacidade', p_msg);
  END LOOP;
END; $f$;
REVOKE ALL ON FUNCTION public.mc18_avisar_admins(integer, text) FROM PUBLIC, anon, authenticated;

-- Meus dados: o que o sistema tem sobre mim, mais viagens futuras e pedidos
CREATE OR REPLACE FUNCTION public.meus_dados() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record; fut int; atrib int; ate date; ped jsonb;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Perfil não encontrado.'; END IF;
  SELECT count(*), max(data_viagem) INTO fut, ate FROM public.solicitacoes s
   WHERE lower(trim(s.email_solicitante)) = lower(trim(p.email)) AND s.data_viagem >= public.mc15_hoje() AND s.status IN ('Pendente', 'Confirmada');
  SELECT count(*) INTO atrib FROM public.solicitacoes s
   WHERE (lower(trim(s.condutor_ida)) = lower(trim(p.email)) OR lower(trim(s.condutor_volta)) = lower(trim(p.email)))
     AND s.data_viagem >= public.mc15_hoje() AND s.status IN ('Pendente', 'Confirmada');
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', t.id, 'tipo', t.tipo, 'status', t.status, 'criado_em', t.criado_em, 'prazo_em', t.prazo_em,
           'resposta', t.resposta, 'automatico', t.automatico) ORDER BY t.criado_em DESC), '[]'::jsonb)
    INTO ped FROM public.pedidos_titular t WHERE t.user_id = p.id;
  RETURN jsonb_build_object(
    'perfil', jsonb_build_object('nome', p.nome, 'email', p.email, 'telefone', p.telefone, 'tipo', p.tipo, 'unidade', p.unidade, 'setor', p.setor,
               'cnh', p.cnh, 'validade_cnh', p.validade_cnh, 'placa', p.placa, 'modelo', p.modelo,
               'privacidade_versao', p.privacidade_versao, 'privacidade_ciente_em', p.privacidade_ciente_em),
    'viagens_futuras', fut, 'viagens_futuras_ate', ate, 'viagens_atribuidas_futuras', atrib, 'pedidos', ped);
END; $f$;

-- Baixar meus dados: cada bloco e independente (se uma tabela nao existir no seu projeto, o bloco sai vazio)
CREATE OR REPLACE FUNCTION public.exportar_meus_dados() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record; r jsonb := '{}'::jsonb; x jsonb; em text;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Perfil não encontrado.'; END IF;
  em := lower(trim(p.email));
  r := r || jsonb_build_object('perfil', (to_jsonb(p) - 'id' - 'superadmin' - 'perfil_acesso_id' - 'secretaria_ativa_id'));
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.data_viagem DESC), '[]') INTO x FROM public.solicitacoes s WHERE lower(trim(s.email_solicitante)) = em;
    r := r || jsonb_build_object('solicitacoes_feitas', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'data_viagem', s.data_viagem, 'hora_saida', s.hora_saida, 'origem', s.origem, 'destino', s.destino, 'status', s.status) ORDER BY s.data_viagem DESC), '[]')
      INTO x FROM public.solicitacoes s WHERE lower(trim(s.condutor_ida)) = em OR lower(trim(s.condutor_volta)) = em;
    r := r || jsonb_build_object('viagens_como_motorista', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(k) - 'lancado_por' ORDER BY k.data_viagem DESC), '[]') INTO x FROM public.km_viagens k WHERE lower(trim(k.email_condutor)) = em;
    r := r || jsonb_build_object('km_das_viagens', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(c) - 'decidido_por' ORDER BY c.pedido_em DESC), '[]') INTO x FROM public.km_correcoes c WHERE lower(trim(c.email_condutor)) = em;
    r := r || jsonb_build_object('pedidos_de_correcao_de_km', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.criado_em DESC), '[]') INTO x FROM public.avaliacoes a WHERE lower(a.avaliador_email) = em;
    r := r || jsonb_build_object('avaliacoes_que_fiz', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(a) ORDER BY a.criado_em DESC), '[]') INTO x FROM public.avaliacoes a WHERE lower(a.avaliado_email) = em;
    r := r || jsonb_build_object('avaliacoes_que_recebi', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(n) ORDER BY n.data_hora DESC), '[]') INTO x FROM public.notificacoes n WHERE lower(trim(n.email_destinatario)) = em;
    r := r || jsonb_build_object('notificacoes', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  BEGIN SELECT COALESCE(jsonb_agg(to_jsonb(t) - 'user_id' - 'decidido_por' ORDER BY t.criado_em DESC), '[]') INTO x FROM public.pedidos_titular t WHERE t.user_id = p.id;
    r := r || jsonb_build_object('pedidos_de_privacidade', x); EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN r || jsonb_build_object('gerado_em', now());
END; $f$;

CREATE OR REPLACE FUNCTION public.pedir_titular(p_tipo text, p_detalhe text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record; novo bigint; d text := btrim(COALESCE(p_detalhe, ''));
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Perfil não encontrado.'; END IF;
  IF p_tipo NOT IN ('acesso', 'correcao', 'outro') THEN RAISE EXCEPTION 'Tipo de pedido inválido.'; END IF;
  IF char_length(d) < 5 OR char_length(d) > 1000 THEN RAISE EXCEPTION 'Descreva o pedido em até 1000 caracteres.'; END IF;
  IF (SELECT count(*) FROM public.pedidos_titular WHERE user_id = p.id AND status = 'aberto') >= 5 THEN
    RAISE EXCEPTION 'Você já tem 5 pedidos abertos. Aguarde a resposta.'; END IF;
  INSERT INTO public.pedidos_titular (user_id, email, nome, secretaria_id, tipo, detalhe) VALUES (p.id, lower(trim(p.email)), p.nome, p.secretaria_id, p_tipo, d)
    RETURNING id INTO novo;
  PERFORM public.mc18_avisar_admins(p.secretaria_id, 'Novo pedido de privacidade de ' || COALESCE(p.nome, p.email) || '.');
  RETURN novo;
END; $f$;

-- Exclusao de conta: o que e do titular sai na hora; viagens realizadas ficam (art. 16, I) e sao
-- anonimizadas pela rotina de guarda (19).
--   p_opcao = 'cancelar'  : cancela as viagens futuras pedidas por mim e avisa motorista e admin
--   p_opcao = 'aguardar'  : as viagens futuras acontecem; o card mostra "Pessoa removida" e o telefone do setor
CREATE OR REPLACE FUNCTION public.excluir_minha_conta(p_opcao text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE p record; em text; hoje date := public.mc15_hoje(); canc int := 0; mant int := 0; r record; fone text;
BEGIN
  SELECT * INTO p FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Perfil não encontrado.'; END IF;
  IF p_opcao NOT IN ('cancelar', 'aguardar') THEN RAISE EXCEPTION 'Escolha o que fazer com as viagens agendadas.'; END IF;
  IF p.tipo = 'admin' THEN RAISE EXCEPTION 'Conta de administrador é encerrada pelo administrador do sistema. Fale com ele.'; END IF;
  IF p.anonimizado_em IS NOT NULL THEN RAISE EXCEPTION 'Esta conta já foi encerrada.'; END IF;
  em := lower(trim(p.email));
  IF p.tipo = 'condutor' AND EXISTS (SELECT 1 FROM public.solicitacoes s WHERE (lower(trim(s.condutor_ida)) = em OR lower(trim(s.condutor_volta)) = em)
        AND s.data_viagem >= hoje AND s.status IN ('Pendente', 'Confirmada')) THEN
    RAISE EXCEPTION 'Você tem viagens atribuídas. Peça ao administrador para redistribuí-las antes de encerrar a conta.';
  END IF;

  FOR r IN SELECT s.id, s.condutor_ida, s.condutor_volta, s.data_viagem, s.unidade, s.setor, s.secretaria_id FROM public.solicitacoes s
            WHERE lower(trim(s.email_solicitante)) = em AND s.data_viagem >= hoje AND s.status IN ('Pendente', 'Confirmada') LOOP
    IF p_opcao = 'cancelar' THEN
      UPDATE public.solicitacoes SET status = 'Cancelada', data_cancel_confirm = now() WHERE id = r.id;
      PERFORM public.mc15_notificar(r.condutor_ida, 'cancelamento', 'Viagem de ' || to_char(r.data_viagem, 'DD/MM') || ' cancelada: a pessoa que pediu encerrou a conta.');
      IF r.condutor_volta IS DISTINCT FROM r.condutor_ida THEN
        PERFORM public.mc15_notificar(r.condutor_volta, 'cancelamento', 'Viagem de ' || to_char(r.data_viagem, 'DD/MM') || ' cancelada: a pessoa que pediu encerrou a conta.');
      END IF;
      canc := canc + 1;
    ELSE
      SELECT ta.telefone INTO fone FROM public.tabelas_apoio ta WHERE ta.unidade = r.unidade AND ta.setor = r.setor AND ta.secretaria_id IS NOT DISTINCT FROM r.secretaria_id LIMIT 1;
      UPDATE public.solicitacoes SET nome_ext = 'Pessoa removida', telefone_ext = NULLIF(btrim(COALESCE(fone, '')), '') WHERE id = r.id;
      mant := mant + 1;
    END IF;
  END LOOP;

  PERFORM public.mc18_travas(false);
  UPDATE public.profiles SET ativo = false, telefone = NULL, cnh = NULL, validade_cnh = NULL, anonimizado_em = now() WHERE id = p.id;
  PERFORM public.mc18_travas(true);
  DELETE FROM public.notificacoes WHERE lower(trim(email_destinatario)) = em;
  BEGIN   -- impede novo login e derruba as sessoes
    UPDATE auth.users SET banned_until = 'infinity' WHERE id = p.id;
    DELETE FROM auth.refresh_tokens WHERE user_id = p.id::text;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  INSERT INTO public.pedidos_titular (user_id, email, nome, secretaria_id, tipo, detalhe, opcao_viagens, status, automatico, decidido_em, resposta)
    VALUES (p.id, em, p.nome, p.secretaria_id, 'exclusao', 'Viagens futuras canceladas: ' || canc || '; mantidas: ' || mant, p_opcao, 'atendido', true, now(),
            'Conta desativada e dados de contato removidos. Viagens realizadas ficam guardadas pelo prazo da política.');
  PERFORM public.mc18_avisar_admins(p.secretaria_id, COALESCE(p.nome, p.email) || ' encerrou a conta. Viagens futuras canceladas: ' || canc || '; mantidas: ' || mant || '.');
  RETURN jsonb_build_object('canceladas', canc, 'mantidas', mant);
END; $f$;

-- Admin: lista e responde pedidos
CREATE OR REPLACE FUNCTION public.listar_pedidos_titular(p_status text DEFAULT NULL) RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  RETURN QUERY SELECT to_jsonb(t) - 'user_id' - 'decidido_por' FROM public.pedidos_titular t
    WHERE (p_status IS NULL OR t.status = p_status) AND public.mc15_eh_admin(t.secretaria_id)
    ORDER BY (t.status = 'aberto') DESC, t.prazo_em;
END; $f$;

CREATE OR REPLACE FUNCTION public.contar_pedidos_titular_abertos() RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT count(*)::int FROM public.pedidos_titular t WHERE t.status = 'aberto' AND public.mc15_eh_admin(t.secretaria_id) $f$;

CREATE OR REPLACE FUNCTION public.decidir_pedido_titular(p_id bigint, p_atendido boolean, p_resposta text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE t record; resp text := btrim(COALESCE(p_resposta, ''));
BEGIN
  SELECT * INTO t FROM public.pedidos_titular WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR NOT public.mc15_eh_admin(t.secretaria_id) THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;
  IF t.status <> 'aberto' THEN RAISE EXCEPTION 'Este pedido já foi respondido.'; END IF;
  IF NOT p_atendido AND char_length(resp) < 3 THEN RAISE EXCEPTION 'Informe o motivo da recusa.'; END IF;
  IF char_length(resp) > 500 THEN RAISE EXCEPTION 'Resposta longa demais.'; END IF;
  UPDATE public.pedidos_titular SET status = CASE WHEN p_atendido THEN 'atendido' ELSE 'recusado' END, resposta = NULLIF(resp, ''),
         decidido_por = auth.uid(), decidido_em = now() WHERE id = p_id;
  PERFORM public.mc15_notificar(t.email, 'privacidade', CASE WHEN p_atendido THEN 'Seu pedido sobre dados pessoais foi atendido.' ELSE 'Seu pedido sobre dados pessoais foi recusado.' END
          || CASE WHEN resp <> '' THEN ' ' || resp ELSE '' END);
END; $f$;

-- ---------------------------------------------------------------------------------------------------------
-- Telefone do setor
-- ---------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.setores_telefones() RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$ SELECT jsonb_build_object('unidade', ta.unidade, 'setor', ta.setor, 'telefone', ta.telefone) FROM public.tabelas_apoio ta
     WHERE NULLIF(btrim(COALESCE(ta.telefone, '')), '') IS NOT NULL AND public.pode_ver_secretaria(ta.secretaria_id) $f$;

-- Agenda publica (Bora La): "Unidade · Setor" e o telefone do SETOR (institucional). Nada de dado de pessoa.
CREATE OR REPLACE FUNCTION public.agenda_publica_veiculos(p_desde date, p_ate date)
RETURNS TABLE (
  sistema text, placa text, motorista text, sentido text, data_viagem date,
  hora_saida time, hora_retorno time, detalhe text, status text, origem text, destino text,
  qtd_pessoas int, nome_solicitante text, telefone_solicitante text, justificativa text
)
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS
$f$
  WITH base AS (
    SELECT s.data_viagem, s.hora_saida, s.hora_retorno, s.origem, s.destino, s.status, s.qtd_pessoas,
           NULLIF(concat_ws(' · ', NULLIF(btrim(s.unidade), ''), NULLIF(btrim(s.setor), '')), '') AS setor_solic,
           (SELECT NULLIF(btrim(ta.telefone), '') FROM public.tabelas_apoio ta
             WHERE ta.unidade = s.unidade AND ta.setor = s.setor AND ta.secretaria_id IS NOT DISTINCT FROM s.secretaria_id LIMIT 1) AS fone_setor,
           p_ida.placa AS placa_ida, p_ida.nome AS nome_ida, p_volta.placa AS placa_volta, p_volta.nome AS nome_volta
      FROM public.solicitacoes s
      LEFT JOIN public.profiles p_ida ON p_ida.email = s.condutor_ida
      LEFT JOIN public.profiles p_volta ON p_volta.email = s.condutor_volta
     WHERE s.status = 'Confirmada' AND (s.condutor_ida IS NOT NULL OR s.condutor_volta IS NOT NULL)
       AND p_desde IS NOT NULL AND p_ate IS NOT NULL AND s.data_viagem BETWEEN p_desde AND p_ate AND (p_ate - p_desde) <= 90
  ),
  pares AS (
    SELECT data_viagem, hora_saida, hora_retorno, origem, destino, status, qtd_pessoas, setor_solic, fone_setor, placa_ida AS placa, nome_ida AS motorista,
           CASE WHEN placa_ida IS NOT DISTINCT FROM placa_volta THEN 'ambos' ELSE 'ida' END AS sentido
      FROM base WHERE placa_ida IS NOT NULL
    UNION ALL
    SELECT data_viagem, hora_saida, hora_retorno, origem, destino, status, qtd_pessoas, setor_solic, fone_setor, placa_volta, nome_volta, 'volta'
      FROM base WHERE placa_volta IS NOT NULL AND placa_ida IS DISTINCT FROM placa_volta
  )
  SELECT DISTINCT 'markcarro'::text, placa, motorista, sentido, data_viagem, hora_saida, hora_retorno,
         (COALESCE(origem, '') || ' → ' || COALESCE(destino, '')), status, origem, destino, qtd_pessoas,
         setor_solic, fone_setor, NULL::text
    FROM pares WHERE placa IS NOT NULL ORDER BY data_viagem, hora_saida;
$f$;
REVOKE ALL ON FUNCTION public.agenda_publica_veiculos(date, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.agenda_publica_veiculos(date, date) TO anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------
-- Permissoes: so quem esta logado executa
-- ---------------------------------------------------------------------------------------------------------
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['admin_privacidade_salvar(jsonb)', 'registrar_ciencia_privacidade(integer)', 'meus_dados()', 'exportar_meus_dados()',
    'pedir_titular(text,text)', 'excluir_minha_conta(text)', 'listar_pedidos_titular(text)', 'contar_pedidos_titular_abertos()',
    'decidir_pedido_titular(bigint,boolean,text)', 'setores_telefones()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

COMMIT;
