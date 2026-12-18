-- MARKCARRO - 13b REVERTER: devolve a anon (e PUBLIC, se tinha) o que o 13b tirou.
DO $$
DECLARE r record;
BEGIN
  IF to_regclass('public.mc13_revogados') IS NULL THEN RAISE NOTICE 'Nada a reverter.'; RETURN; END IF;
  FOR r IN SELECT assinatura, tinha_public FROM public.mc13_revogados LOOP
    BEGIN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon', r.assinatura);
      IF r.tinha_public THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO PUBLIC', r.assinatura); END IF;
    EXCEPTION WHEN undefined_function THEN NULL; END;
  END LOOP;
  DROP TABLE public.mc13_revogados;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
