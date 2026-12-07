-- ============================================================================
-- MARKCARRO - 05 TESTE (rode DEPOIS do 05_avisos_cadastro.sql)
-- Tudo e desfeito ao final. Resultado: "ETAPA 5 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);
DO $$
DECLARE n integer := 0; r bigint; msg text; sB integer;
  adminB uuid := '00000000-0000-0000-0000-00000f000001';
  pend1  uuid := '00000000-0000-0000-0000-00000f000002';
BEGIN
 BEGIN
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE E','TSE') RETURNING id INTO sB;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (adminB,'adminb@teste5.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (adminB,'admin','Admin E','adminb@teste5.invalid',sB)
    ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sB, situacao_conta='aprovado', ativo=true;
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES (pend1,'p1@teste5.invalid', json_build_object('tipo','solicitante','nome','P1','secretaria_id',sB)::jsonb);
  IF (SELECT aviso_cadastro_em IS NOT NULL OR aviso_decisao_em IS NOT NULL FROM public.profiles WHERE id=pend1) THEN RAISE EXCEPTION 'FALHA: aviso ja nasce preenchido'; END IF; n:=n+1;
  -- servidor (Edge Function) marca o aviso
  UPDATE public.profiles SET aviso_cadastro_em = now() WHERE id=pend1;
  IF (SELECT aviso_cadastro_em IS NULL FROM public.profiles WHERE id=pend1) THEN RAISE EXCEPTION 'FALHA: servidor nao conseguiu marcar o aviso'; END IF; n:=n+1;
  -- a propria pessoa nao consegue apagar nem alterar a marca
  PERFORM set_config('request.jwt.claims', json_build_object('sub',pend1::text,'email','p1@teste5.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.profiles SET aviso_cadastro_em = NULL, aviso_decisao_em = now() WHERE id=pend1;
  RESET ROLE;
  IF (SELECT aviso_cadastro_em IS NULL OR aviso_decisao_em IS NOT NULL FROM public.profiles WHERE id=pend1) THEN RAISE EXCEPTION 'FALHA: pessoa mexeu nos controles de aviso'; END IF; n:=n+1;
  -- admin da secretaria aprova (continua funcionando) e a regra de ouro segue valendo
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB::text,'email','adminb@teste5.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.decidir_cadastro(pend1,'aprovar');
  RESET ROLE;
  IF (SELECT situacao_conta||ativo FROM public.profiles WHERE id=pend1) <> 'aprovadotrue' THEN RAISE EXCEPTION 'FALHA: aprovar apos etapa 05'; END IF; n:=n+1;
  IF (SELECT situacao_em IS NULL OR situacao_por IS DISTINCT FROM adminB FROM public.profiles WHERE id=pend1) THEN RAISE EXCEPTION 'FALHA: situacao_em/situacao_por nao gravados'; END IF; n:=n+1;
  RAISE EXCEPTION 'OK_TESTE';
 EXCEPTION WHEN OTHERS THEN msg := SQLERRM;
 END;
 IF msg = 'OK_TESTE' THEN INSERT INTO _resultado_teste VALUES ('ETAPA 5 OK (' || n || ' verificacoes). Nada foi gravado.');
 ELSE INSERT INTO _resultado_teste VALUES (msg); END IF;
END $$;
SELECT resultado FROM _resultado_teste;
