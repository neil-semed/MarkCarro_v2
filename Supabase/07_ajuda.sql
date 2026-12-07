-- ============================================================================
-- MARKCARRO - 07: AJUDA E TUTORIAIS (ETAPA 7)
-- ANTES: etapas 01 a 06 ja aplicadas.
-- COMO: Supabase > SQL Editor > New query > cole TUDO > Run. Uma unica vez.
-- So cria 1 tabela nova (ajuda_guias) e 1 funcao. Nao altera nem apaga nada existente.
-- Os guias padrao ja vem dentro do aplicativo; a tabela guarda apenas o que
-- o Admin (da propria secretaria) ou o superadmin (padrao de todas) editar.
-- Resultado: "CONFERENCIA OK".
-- ============================================================================
DO $$
BEGIN
  IF to_regprocedure('public.minha_secretaria()') IS NULL OR to_regclass('public.secretarias') IS NULL THEN
    RAISE EXCEPTION 'Rode primeiro as etapas anteriores. Nada foi alterado.';
  END IF;
  IF to_regclass('public.ajuda_guias') IS NOT NULL THEN
    RAISE EXCEPTION 'Esta etapa ja foi aplicada. Nada foi alterado.';
  END IF;
END $$;

CREATE TABLE public.ajuda_guias (
  id bigserial PRIMARY KEY,
  secretaria_id integer REFERENCES public.secretarias(id) ON DELETE CASCADE,   -- NULL = padrao de todas (superadmin)
  chave text NOT NULL,                                                        -- identifica o guia (igual ao guia padrao do app, ou 'extra-...' para guias novos)
  perfil text NOT NULL CHECK (perfil IN ('solicitante','condutor','admin')),
  titulo text NOT NULL CHECK (char_length(titulo) BETWEEN 1 AND 120),
  passos text NOT NULL DEFAULT '' CHECK (char_length(passos) <= 4000),        -- um passo por linha
  dica text CHECK (dica IS NULL OR char_length(dica) <= 500),
  ordem integer NOT NULL DEFAULT 100,
  visivel boolean NOT NULL DEFAULT true,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por uuid
);
CREATE UNIQUE INDEX ajuda_guias_unico ON public.ajuda_guias (COALESCE(secretaria_id, 0), chave);
ALTER TABLE public.ajuda_guias ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.mc7_ajuda_carimbo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  NEW.atualizado_em := now();
  NEW.atualizado_por := auth.uid();
  RETURN NEW;
END;
$f$;
CREATE TRIGGER mc7_ajuda_carimbo BEFORE INSERT OR UPDATE ON public.ajuda_guias
  FOR EACH ROW EXECUTE FUNCTION public.mc7_ajuda_carimbo();

-- Le: o padrao de todas + os guias da secretaria em que a pessoa trabalha
CREATE POLICY "mc7 le guias" ON public.ajuda_guias FOR SELECT TO authenticated
  USING (secretaria_id IS NULL OR secretaria_id = public.minha_secretaria());
-- Escreve: Admin so na propria secretaria; superadmin tambem no padrao (secretaria_id nulo)
CREATE POLICY "mc7 admin escreve guias" ON public.ajuda_guias FOR ALL TO authenticated
  USING ((public.is_admin() AND secretaria_id = public.minha_secretaria()) OR (public.is_superadmin() AND secretaria_id IS NULL))
  WITH CHECK ((public.is_admin() AND secretaria_id = public.minha_secretaria()) OR (public.is_superadmin() AND secretaria_id IS NULL));
REVOKE ALL ON public.ajuda_guias FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ajuda_guias TO authenticated;
GRANT USAGE ON SEQUENCE public.ajuda_guias_id_seq TO authenticated;

-- Tela de login ("Como usar"): so o padrao de todas, so para Solicitante, so os visiveis
CREATE FUNCTION public.ajuda_guias_publicas() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('chave', g.chave, 'perfil', g.perfil, 'titulo', g.titulo,
           'passos', g.passos, 'dica', g.dica, 'ordem', g.ordem, 'visivel', g.visivel) ORDER BY g.ordem), '[]'::jsonb)
  FROM public.ajuda_guias g WHERE g.secretaria_id IS NULL AND g.perfil = 'solicitante';
$f$;
REVOKE ALL ON FUNCTION public.ajuda_guias_publicas() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ajuda_guias_publicas() TO anon, authenticated;

SELECT 'RESULTADO' AS item, 'CONFERENCIA OK' AS valor;
