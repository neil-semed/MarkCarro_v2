-- ============================================================================
-- MARKCARRO - ETAPA 13: BLINDAGEM DE SEGURANÇA DO BANCO (revisão de segurança 12/2026)
-- Rode inteiro no SQL Editor do Supabase (projeto do MarkCarro). Pode rodar mais de uma vez.
-- Para desfazer: 13_reverter.sql.  Para conferir: 13_teste_isolamento.sql.
--
-- O que faz (nada aqui apaga ou altera dados existentes):
--  1. profiles.email passa a ser imutável para quem não é admin (impedia um usuário
--     de "virar" outro condutor/solicitante trocando o e-mail do próprio perfil).
--  2. completar_cadastro_proprio (aberta a anon): só aceita perfil recém-criado E ainda
--     "pendente", só do próprio usuário quando há login, e limita tamanhos.
--  3. agenda_publica_veiculos (aberta a anon, usada pelo Bora Lá): sem login deixa de devolver
--     telefone, justificativa e o nome completo/e-mail do solicitante (nome vira "Maria S.").
--     Com login (MarkCarro) continua igual.
--  4. Defesa em profundidade contra XSS no banco: "<" e ">" digitados em campos de texto de
--     profiles/solicitacoes/notificacoes são trocados por "‹" e "›" (a tela já escapa tudo,
--     isto protege também e-mails, PDFs e outros sistemas que leiam o banco).
-- ============================================================================

-- 1. E-mail do perfil não muda por conta própria ---------------------------------------------
CREATE OR REPLACE FUNCTION public.mc13_proteger_email_profiles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.email := OLD.email;
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS mc13_proteger_email_profiles ON public.profiles;
CREATE TRIGGER mc13_proteger_email_profiles BEFORE UPDATE OF email ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.mc13_proteger_email_profiles();

-- 2. Cadastro próprio: janela curta + só conta pendente + só o dono + tamanhos limitados ------
CREATE OR REPLACE FUNCTION public.completar_cadastro_proprio(p_user_id uuid, p_dados jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
DECLARE cap integer; val date;
BEGIN
  IF p_user_id IS NULL OR p_dados IS NULL OR jsonb_typeof(p_dados) <> 'object' THEN
    RAISE EXCEPTION 'Dados inválidos.';
  END IF;
  IF auth.uid() IS NOT NULL AND auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Cadastro não encontrado ou expirado. Tente se cadastrar novamente.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND situacao_conta = 'pendente' AND created_at > now() - interval '15 minutes'
  ) THEN
    RAISE EXCEPTION 'Cadastro não encontrado ou expirado. Tente se cadastrar novamente.';
  END IF;
  BEGIN cap := NULLIF(p_dados->>'capacidade', '')::integer; EXCEPTION WHEN OTHERS THEN cap := NULL; END;
  IF cap IS NOT NULL AND (cap < 1 OR cap > 100) THEN cap := NULL; END IF;
  BEGIN val := NULLIF(p_dados->>'validade_cnh', '')::date; EXCEPTION WHEN OTHERS THEN val := NULL; END;

  UPDATE public.profiles SET
    telefone = COALESCE(left(NULLIF(p_dados->>'telefone', ''), 30), telefone),
    unidade = COALESCE(left(NULLIF(p_dados->>'unidade', ''), 150), unidade),
    setor = COALESCE(left(NULLIF(p_dados->>'setor', ''), 150), setor),
    placa = COALESCE(left(NULLIF(p_dados->>'placa', ''), 10), placa),
    modelo = COALESCE(left(NULLIF(p_dados->>'modelo', ''), 80), modelo),
    capacidade = COALESCE(cap, capacidade),
    categoria = COALESCE(left(NULLIF(p_dados->>'categoria', ''), 10), categoria),
    cnh = COALESCE(left(NULLIF(p_dados->>'cnh', ''), 30), cnh),
    validade_cnh = COALESCE(val, validade_cnh)
  WHERE id = p_user_id;
END;
$f$;
GRANT EXECUTE ON FUNCTION public.completar_cadastro_proprio(uuid, jsonb) TO anon, authenticated;

-- 3. Agenda pública (Bora Lá): sem login, sem dado pessoal ------------------------------------
CREATE OR REPLACE FUNCTION public.mc13_mascarar_nome(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS
$f$
  SELECT CASE
    WHEN p IS NULL OR btrim(p) = '' THEN NULL
    WHEN position('@' in p) > 0 THEN initcap(split_part(split_part(p, '@', 1), '.', 1))
    WHEN array_length(regexp_split_to_array(btrim(p), '\s+'), 1) = 1 THEN btrim(p)
    ELSE (regexp_split_to_array(btrim(p), '\s+'))[1] || ' ' ||
         upper(left((regexp_split_to_array(btrim(p), '\s+'))[array_length(regexp_split_to_array(btrim(p), '\s+'), 1)], 1)) || '.'
  END
$f$;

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
    status, origem, destino, qtd_pessoas,
    -- SEGURANÇA (13): sem login (anon) não sai dado pessoal do solicitante
    CASE WHEN auth.uid() IS NULL THEN public.mc13_mascarar_nome(nome_solicitante) ELSE nome_solicitante END AS nome_solicitante,
    CASE WHEN auth.uid() IS NULL THEN NULL ELSE telefone_solicitante END AS telefone_solicitante,
    CASE WHEN auth.uid() IS NULL THEN NULL ELSE justificativa END AS justificativa
  FROM pares
  WHERE placa IS NOT NULL
  ORDER BY data_viagem, hora_saida;
$f$;

GRANT EXECUTE ON FUNCTION public.agenda_publica_veiculos(date, date) TO anon, authenticated;

-- 4. "<" e ">" viram "‹" e "›" nos campos de texto livre ---------------------------------------
CREATE OR REPLACE FUNCTION public.mc13_limpar_texto() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS
$f$
DECLARE v jsonb; c text; t text; mudou boolean := false;
BEGIN
  v := to_jsonb(NEW);
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF jsonb_typeof(v -> c) = 'string' THEN
      t := v ->> c;
      IF t ~ '[<>]' THEN
        v := jsonb_set(v, ARRAY[c], to_jsonb(translate(t, '<>', '‹›')));
        mudou := true;
      END IF;
    END IF;
  END LOOP;
  IF mudou THEN NEW := jsonb_populate_record(NEW, v); END IF;
  RETURN NEW;
END;
$f$;

DO $$
DECLARE
  alvo record; cols text;
BEGIN
  FOR alvo IN
    SELECT * FROM (VALUES
      ('profiles',     ARRAY['nome','unidade','setor','placa','modelo','categoria','cnh','telefone']),
      ('solicitacoes', ARRAY['origem','destino','justificativa','nome_ext','telefone_ext','unidade','setor',
                             'endereco_origem','endereco_destino','observacao','observacoes','motivo_rejeicao']),
      ('notificacoes', ARRAY['titulo','mensagem'])
    ) AS t(tabela, candidatas)
  LOOP
    IF to_regclass('public.' || alvo.tabela) IS NULL THEN CONTINUE; END IF;
    SELECT string_agg(quote_literal(column_name), ', ') INTO cols
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = alvo.tabela
       AND data_type IN ('text', 'character varying')
       AND column_name = ANY (alvo.candidatas);
    IF cols IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS mc13_limpar_texto ON public.%I', alvo.tabela);
    EXECUTE format('CREATE TRIGGER mc13_limpar_texto BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mc13_limpar_texto(%s)',
                   alvo.tabela, cols);
  END LOOP;
END $$;

-- Conferência rápida:
--   SELECT * FROM public.agenda_publica_veiculos(current_date, current_date + 30);  -- no SQL Editor (sem JWT) já vem mascarado
--   SELECT tgname, tgrelid::regclass FROM pg_trigger WHERE tgname LIKE 'mc13_%';
