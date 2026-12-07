-- ============================================================================
-- MARKCARRO - 07 TESTE (rode DEPOIS do 07_ajuda.sql)
-- Tudo e desfeito ao final. Resultado: "ETAPA 7 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);
DO $$
DECLARE n integer := 0; msg text; sB integer; sC integer; c integer; supa uuid; j jsonb;
  admB uuid := '00000000-0000-0000-0000-00000f070001';
  admC uuid := '00000000-0000-0000-0000-00000f070002';
  solB uuid := '00000000-0000-0000-0000-00000f070003';
BEGIN
 BEGIN
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE B7','TB7') RETURNING id INTO sB;
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE C7','TC7') RETURNING id INTO sC;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (admB,'admb@teste7.invalid'),(admC,'admc@teste7.invalid'),(solB,'solb@teste7.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (admB,'admin','Adm B','admb@teste7.invalid',sB) ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sB;
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (admC,'admin','Adm C','admc@teste7.invalid',sC) ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sC;
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (solB,'solicitante','Sol B','solb@teste7.invalid',sB) ON CONFLICT (id) DO UPDATE SET tipo='solicitante', secretaria_id=sB;
  UPDATE public.profiles SET situacao_conta='aprovado', ativo=true WHERE email LIKE '%@teste7.invalid';
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  -- dados de partida (servidor)
  INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo,passos) VALUES
    (NULL,'sol-teste','solicitante','GLOBAL SOL','a'),(NULL,'adm-teste','admin','GLOBAL ADM','a'),(sC,'sol-teste','solicitante','DE-C','a');

  -- Admin B: le global + propria, nunca a de C
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admB::text,'email','admb@teste7.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM public.ajuda_guias WHERE titulo = 'DE-C'; IF c <> 0 THEN RAISE EXCEPTION 'FALHA: Admin B leu guia de C'; END IF; n:=n+1;
  SELECT count(*) INTO c FROM public.ajuda_guias WHERE titulo LIKE 'GLOBAL%'; IF c <> 2 THEN RAISE EXCEPTION 'FALHA: Admin B nao leu o padrao (%)', c; END IF; n:=n+1;
  INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo,passos,atualizado_por) VALUES (sB,'sol-teste','solicitante','B EDITADO','x', admC);
  RESET ROLE;
  IF (SELECT atualizado_por FROM public.ajuda_guias WHERE secretaria_id=sB AND chave='sol-teste') <> admB THEN RAISE EXCEPTION 'FALHA: carimbo de autor falsificavel'; END IF; n:=n+1;
  -- Admin B nao escreve em C, nem no padrao
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sC,'novo','admin','invasao'); RESET ROLE; RAISE EXCEPTION 'FALHA: Admin B escreveu em C';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  SET LOCAL ROLE authenticated;
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (NULL,'novo','admin','invasao global'); RESET ROLE; RAISE EXCEPTION 'FALHA: Admin B escreveu no padrao';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  SET LOCAL ROLE authenticated;
  UPDATE public.ajuda_guias SET titulo='HACK' WHERE secretaria_id IS NULL OR secretaria_id = sC;
  DELETE FROM public.ajuda_guias WHERE secretaria_id IS NULL OR secretaria_id = sC;
  RESET ROLE;
  IF (SELECT count(*) FROM public.ajuda_guias WHERE secretaria_id IS NULL AND titulo LIKE 'GLOBAL%') <> 2 OR (SELECT count(*) FROM public.ajuda_guias WHERE secretaria_id=sC AND titulo='DE-C') <> 1 THEN RAISE EXCEPTION 'FALHA: Admin B alterou/apagou padrao ou guia de C'; END IF; n:=n+1;
  -- Admin B edita e apaga ("restaurar") o proprio
  SET LOCAL ROLE authenticated;
  UPDATE public.ajuda_guias SET titulo='B EDITADO 2' WHERE secretaria_id=sB;
  RESET ROLE;
  IF (SELECT titulo FROM public.ajuda_guias WHERE secretaria_id=sB AND chave='sol-teste') <> 'B EDITADO 2' THEN RAISE EXCEPTION 'FALHA: Admin B nao editou o proprio'; END IF; n:=n+1;
  SET LOCAL ROLE authenticated;
  DELETE FROM public.ajuda_guias WHERE secretaria_id=sB;
  RESET ROLE;
  IF EXISTS (SELECT 1 FROM public.ajuda_guias WHERE secretaria_id=sB) THEN RAISE EXCEPTION 'FALHA: Admin B nao restaurou (apagou) o proprio'; END IF; n:=n+1;
  -- restricoes de dados
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sB,'x','gestor','t'); RAISE EXCEPTION 'FALHA: perfil invalido aceito';
  EXCEPTION WHEN check_violation THEN NULL; END; n:=n+1;
  INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sB,'dup','admin','t');
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sB,'dup','admin','t2'); RAISE EXCEPTION 'FALHA: chave duplicada aceita';
  EXCEPTION WHEN unique_violation THEN NULL; END; n:=n+1;
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (NULL,'dup','admin','t'); INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (NULL,'dup','admin','t2'); RAISE EXCEPTION 'FALHA: chave global duplicada aceita';
  EXCEPTION WHEN unique_violation THEN NULL; END; n:=n+1;
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sB,'longo','admin',repeat('x',121)); RAISE EXCEPTION 'FALHA: titulo gigante aceito';
  EXCEPTION WHEN check_violation THEN NULL; END; n:=n+1;
  -- Solicitante le (padrao + secretaria) mas nao escreve
  INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sB,'sol-teste','solicitante','B VISIVEL');
  PERFORM set_config('request.jwt.claims', json_build_object('sub',solB::text,'email','solb@teste7.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM public.ajuda_guias WHERE titulo IN ('B VISIVEL','GLOBAL SOL'); IF c <> 2 THEN RAISE EXCEPTION 'FALHA: solicitante nao le (%)', c; END IF; n:=n+1;
  BEGIN INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (sB,'s1','solicitante','x'); RESET ROLE; RAISE EXCEPTION 'FALHA: solicitante escreveu';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  SET LOCAL ROLE authenticated; DELETE FROM public.ajuda_guias WHERE secretaria_id=sB; RESET ROLE;
  IF NOT EXISTS (SELECT 1 FROM public.ajuda_guias WHERE secretaria_id=sB AND titulo='B VISIVEL') THEN RAISE EXCEPTION 'FALHA: solicitante apagou'; END IF; n:=n+1;
  -- Anonimo: tabela fechada; funcao publica devolve so o padrao de Solicitante
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  BEGIN PERFORM 1 FROM public.ajuda_guias LIMIT 1; RESET ROLE; RAISE EXCEPTION 'FALHA: anonimo leu a tabela';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  SET LOCAL ROLE anon; j := public.ajuda_guias_publicas(); RESET ROLE;
  IF j::text NOT LIKE '%GLOBAL SOL%' OR j::text LIKE '%GLOBAL ADM%' OR j::text LIKE '%DE-C%' OR j::text LIKE '%B VISIVEL%' THEN RAISE EXCEPTION 'FALHA: funcao publica %', j; END IF; n:=n+1;
  -- Superadmin edita o padrao
  SELECT id INTO supa FROM public.profiles WHERE superadmin AND tipo='admin' LIMIT 1;
  IF supa IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub',supa::text,'email','x','role','authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    UPDATE public.ajuda_guias SET titulo='GLOBAL SOL v2' WHERE secretaria_id IS NULL AND chave='sol-teste';
    INSERT INTO public.ajuda_guias(secretaria_id,chave,perfil,titulo) VALUES (NULL,'extra-1','condutor','novo padrao');
    RESET ROLE;
    IF NOT EXISTS (SELECT 1 FROM public.ajuda_guias WHERE secretaria_id IS NULL AND titulo='GLOBAL SOL v2') OR NOT EXISTS (SELECT 1 FROM public.ajuda_guias WHERE chave='extra-1') THEN RAISE EXCEPTION 'FALHA: superadmin nao editou o padrao'; END IF; n:=n+1;
  END IF;
  RAISE EXCEPTION 'OK_TESTE';
 EXCEPTION WHEN OTHERS THEN msg := SQLERRM;
 END;
 IF msg = 'OK_TESTE' THEN INSERT INTO _resultado_teste VALUES ('ETAPA 7 OK (' || n || ' verificacoes). Nada foi gravado.');
 ELSE INSERT INTO _resultado_teste VALUES (msg); END IF;
END $$;
SELECT resultado FROM _resultado_teste;
