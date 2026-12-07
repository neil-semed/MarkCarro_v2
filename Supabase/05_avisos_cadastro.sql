-- ============================================================================
-- MARKCARRO - 05: AVISOS POR E-MAIL DE CADASTRO (ETAPA 5)
-- ============================================================================
-- ANTES: etapas 01 a 04 ja aplicadas.
-- COMO: Supabase > SQL Editor > New query > cole TUDO > Run. Uma unica vez.
-- TUDO OU NADA. So adiciona 2 colunas (controle para nao mandar o mesmo aviso duas vezes)
-- e protege essas colunas. Nao apaga nada. Resultado: "CONFERENCIA OK".
-- ============================================================================
DO $$
BEGIN
  IF to_regprocedure('public.decidir_cadastro(uuid,text)') IS NULL THEN
    RAISE EXCEPTION 'Rode primeiro o 04_contas.sql. Nada foi alterado.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.migracao_01_backup WHERE tipo = 'funcao05') THEN
    RAISE EXCEPTION 'Esta etapa ja foi aplicada. Nada foi alterado.';
  END IF;
END $$;

INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'funcao05', p.proname, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'mc4_situacao_conta';
INSERT INTO public.migracao_01_backup(tipo, nome, definicao)
SELECT 'contagem05', 'profiles', count(*)::text FROM public.profiles;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS aviso_cadastro_em timestamptz;   -- aviso "novo cadastro" ao Admin ja enviado
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS aviso_decisao_em timestamptz;    -- aviso "aprovado/recusado" a pessoa ja enviado

CREATE OR REPLACE FUNCTION public.mc4_situacao_conta() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      NEW.situacao_conta := 'pendente'; NEW.situacao_em := NULL; NEW.situacao_por := NULL;
      NEW.aviso_cadastro_em := NULL; NEW.aviso_decisao_em := NULL;
    END IF;
  ELSIF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    NEW.situacao_conta := OLD.situacao_conta; NEW.situacao_em := OLD.situacao_em; NEW.situacao_por := OLD.situacao_por;
    NEW.aviso_cadastro_em := OLD.aviso_cadastro_em; NEW.aviso_decisao_em := OLD.aviso_decisao_em;
  END IF;
  IF NEW.situacao_conta <> 'aprovado' THEN NEW.ativo := false; END IF;
  RETURN NEW;
END;
$f$;

DO $$
DECLARE antes bigint; depois bigint;
BEGIN
  SELECT definicao::bigint INTO antes FROM public.migracao_01_backup WHERE tipo = 'contagem05' AND nome = 'profiles';
  SELECT count(*) INTO depois FROM public.profiles;
  IF antes <> depois THEN RAISE EXCEPTION 'Quantidade de perfis mudou. Nada foi alterado.'; END IF;
END $$;

SELECT 'perfis' AS item, count(*)::text AS valor FROM public.profiles
UNION ALL SELECT 'RESULTADO', 'CONFERENCIA OK';
