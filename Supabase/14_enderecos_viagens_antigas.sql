-- ============================================================================
-- MARKCARRO - ETAPA 14: mostra o endereco nos cards das viagens ANTIGAS
-- Rode no SQL Editor do Supabase. Seguro rodar mais de uma vez.
--
-- Os cards agora mostram o endereco do local abaixo do nome (texto gravado em
-- origem_mapa / destino_mapa). Viagens criadas antes da Etapa 3 nao tem esse texto.
-- Este script preenche SOMENTE os campos vazios, com o endereco cadastrado:
--   1) endereco do Local de mesmo nome (na mesma secretaria);
--   2) se o Local nao tem endereco, o da Unidade de mesmo nome.
-- Nunca sobrescreve texto que ja existe. Viagem cujo local nao tem endereco continua sem linha.
-- Guarda os ids alterados em mc14_backfill_enderecos (para reverter com 14_reverter.sql).
-- ============================================================================
BEGIN;

CREATE OR REPLACE FUNCTION public._nome_chave(t text) RETURNS text LANGUAGE sql IMMUTABLE AS
$f$ SELECT lower(regexp_replace(trim(COALESCE(t, '')), '\s+', ' ', 'g')) $f$;

CREATE TABLE IF NOT EXISTS public.mc14_backfill_enderecos (
  solicitacao_id text NOT NULL,
  campo          text NOT NULL CHECK (campo IN ('origem_mapa', 'destino_mapa')),
  feito_em       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (solicitacao_id, campo)
);
ALTER TABLE public.mc14_backfill_enderecos ENABLE ROW LEVEL SECURITY;   -- sem policy: so o admin do banco enxerga
REVOKE ALL ON public.mc14_backfill_enderecos FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.mc14_endereco_por_nome(p_texto text, p_sec integer) RETURNS text
LANGUAGE sql STABLE SET search_path TO 'public' AS
$f$
  SELECT COALESCE(
    (SELECT NULLIF(btrim(l.endereco), '') FROM public.locais l
      WHERE l.secretaria_id = p_sec AND public._nome_chave(l.nome) = public._nome_chave(p_texto)
        AND NULLIF(btrim(COALESCE(l.endereco, '')), '') IS NOT NULL LIMIT 1),
    (SELECT NULLIF(btrim(u.endereco), '') FROM public.unidades u
      WHERE u.secretaria_id = p_sec AND public._nome_chave(u.nome) = public._nome_chave(p_texto)
        AND NULLIF(btrim(COALESCE(u.endereco, '')), '') IS NOT NULL LIMIT 1))
$f$;
REVOKE ALL ON FUNCTION public.mc14_endereco_por_nome(text, integer) FROM PUBLIC, anon, authenticated;

-- Gatilhos de usuario ficam desligados so durante o preenchimento (evita avisos e marcas de "editado").
ALTER TABLE public.solicitacoes DISABLE TRIGGER USER;

INSERT INTO public.mc14_backfill_enderecos (solicitacao_id, campo)
SELECT s.id::text, 'origem_mapa' FROM public.solicitacoes s
 WHERE NULLIF(btrim(COALESCE(s.origem_mapa, '')), '') IS NULL
   AND public.mc14_endereco_por_nome(s.origem, s.secretaria_id) IS NOT NULL
ON CONFLICT DO NOTHING;
INSERT INTO public.mc14_backfill_enderecos (solicitacao_id, campo)
SELECT s.id::text, 'destino_mapa' FROM public.solicitacoes s
 WHERE NULLIF(btrim(COALESCE(s.destino_mapa, '')), '') IS NULL
   AND public.mc14_endereco_por_nome(s.destino, s.secretaria_id) IS NOT NULL
ON CONFLICT DO NOTHING;

UPDATE public.solicitacoes s SET origem_mapa = public.mc14_endereco_por_nome(s.origem, s.secretaria_id)
 WHERE NULLIF(btrim(COALESCE(s.origem_mapa, '')), '') IS NULL
   AND public.mc14_endereco_por_nome(s.origem, s.secretaria_id) IS NOT NULL;
UPDATE public.solicitacoes s SET destino_mapa = public.mc14_endereco_por_nome(s.destino, s.secretaria_id)
 WHERE NULLIF(btrim(COALESCE(s.destino_mapa, '')), '') IS NULL
   AND public.mc14_endereco_por_nome(s.destino, s.secretaria_id) IS NOT NULL;

ALTER TABLE public.solicitacoes ENABLE TRIGGER USER;

DO $$
DECLARE n_o int; n_d int; sem int;
BEGIN
  SELECT count(*) FILTER (WHERE campo = 'origem_mapa'), count(*) FILTER (WHERE campo = 'destino_mapa')
    INTO n_o, n_d FROM public.mc14_backfill_enderecos;
  SELECT count(*) INTO sem FROM public.solicitacoes s
   WHERE NULLIF(btrim(COALESCE(s.origem_mapa, '')), '') IS NULL OR NULLIF(btrim(COALESCE(s.destino_mapa, '')), '') IS NULL;
  RAISE NOTICE 'Etapa 14: % origens e % destinos preenchidos (total acumulado). Viagens ainda com algum ponto sem endereco: % (local sem endereco cadastrado).', n_o, n_d, sem;
END $$;

DROP FUNCTION public.mc14_endereco_por_nome(text, integer);
COMMIT;
