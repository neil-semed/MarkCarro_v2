-- ============================================================================
-- MARKCARRO - 13b (OPCIONAL, recomendado): fecha para visitantes sem login (anon) todas as
-- funções do banco, menos as 4 que o cadastro/Bora Lá usam. Hoje, no Supabase, toda função
-- nova nasce executável por anon; quase todas já recusam quem não é admin, mas "fechar a
-- porta" é mais seguro do que confiar em cada checagem interna.
--
-- Segurança do script: NÃO mexe em função que apareça em alguma política (RLS) aplicável a anon,
-- registra tudo em public.mc13_revogados e o 13b_reverter devolve exatamente o que tirou.
-- Quem está logado (authenticated) continua executando tudo, como antes.
-- Rode primeiro o 00_diagnostico_seguranca.sql, se quiser ver a lista antes.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.mc13_revogados (
  assinatura text PRIMARY KEY,
  tinha_public boolean NOT NULL,
  em timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mc13_revogados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mc13_revogados FROM anon, authenticated;

DO $$
DECLARE
  f record; n integer := 0; politicas text;
  permitidas text[] := ARRAY['listar_secretarias_publicas', 'ajuda_guias_publicas', 'agenda_publica_veiculos', 'completar_cadastro_proprio', 'privacidade_info'];
BEGIN
  -- texto de todas as políticas que valem para anon/PUBLIC (para não quebrar função usada em RLS)
  SELECT COALESCE(string_agg(COALESCE(pg_get_expr(p.polqual, p.polrelid), '') || ' ' || COALESCE(pg_get_expr(p.polwithcheck, p.polrelid), ''), ' '), '')
    INTO politicas
    FROM pg_policy p
   WHERE p.polroles = '{0}'::oid[] OR (SELECT oid FROM pg_roles WHERE rolname = 'anon') = ANY (p.polroles);

  FOR f IN
    SELECT p.oid, p.proname, p.oid::regprocedure::text AS assinatura,
           has_function_privilege('public', p.oid, 'EXECUTE') AS tem_public
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.prokind = 'f'
       AND p.prorettype <> 'trigger'::regtype
       AND has_function_privilege('anon', p.oid, 'EXECUTE')
       AND NOT (p.proname = ANY (permitidas))
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')   -- ignora extensões
  LOOP
    IF politicas LIKE '%' || f.proname || '(%' THEN
      RAISE NOTICE 'Mantida (usada em política RLS de anon): %', f.assinatura;
      CONTINUE;
    END IF;
    INSERT INTO public.mc13_revogados(assinatura, tinha_public) VALUES (f.assinatura, f.tem_public) ON CONFLICT DO NOTHING;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f.assinatura);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f.assinatura);
    n := n + 1;
  END LOOP;
  RAISE NOTICE '13b: % função(ões) fechadas para anon. Lista em public.mc13_revogados.', n;
END $$;

-- As 4 permitidas ficam explicitamente abertas:
GRANT EXECUTE ON FUNCTION public.listar_secretarias_publicas() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ajuda_guias_publicas() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agenda_publica_veiculos(date, date) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.completar_cadastro_proprio(uuid, jsonb) TO anon, authenticated;

-- Funções criadas no futuro: não nascem mais abertas para anon (vale para o dono "postgres").
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;   -- (padrão do Postgres: toda função nova nasce executável por PUBLIC)
-- Quem está logado continua recebendo EXECUTE automaticamente nas funções novas (padrão do Supabase para 'authenticated').
