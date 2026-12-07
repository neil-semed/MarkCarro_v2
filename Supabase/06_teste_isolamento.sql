-- ============================================================================
-- MARKCARRO - 06 TESTE (rode DEPOIS do 06_comparar_secretarias.sql)
-- Tudo e desfeito ao final. Resultado: "ETAPA 6 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);
DO $$
DECLARE n integer := 0; msg text; sB integer; sC integer; sD integer; j jsonb; k text;
  admB uuid := '00000000-0000-0000-0000-00000f060001';
  admC uuid := '00000000-0000-0000-0000-00000f060002';
  solB uuid := '00000000-0000-0000-0000-00000f060003';
  supa uuid;
BEGIN
 BEGIN
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE B6','TB6') RETURNING id INTO sB;
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE C6','TC6') RETURNING id INTO sC;
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE D6','TD6') RETURNING id INTO sD;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (admB,'admb@teste6.invalid'),(admC,'admc@teste6.invalid'),(solB,'solb@teste6.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (admB,'admin','Adm B','admb@teste6.invalid',sB)
    ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sB;
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (admC,'admin','Adm C','admc@teste6.invalid',sC)
    ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sC;
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (solB,'solicitante','Sol B','solb@teste6.invalid',sB)
    ON CONFLICT (id) DO UPDATE SET tipo='solicitante', secretaria_id=sB;
  UPDATE public.profiles SET situacao_conta='aprovado', ativo=true WHERE email LIKE '%@teste6.invalid';
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  -- dados: B 3 viagens (1 cancelada, 1 desprezada), C 2, D 1
  INSERT INTO public.solicitacoes(secretaria_id,data_viagem,data_solicitacao,qtd_pessoas,status,unidade,destino,email_solicitante,hora_saida) VALUES
   (sB,'2030-05-10','2030-05-05 12:00-03',10,'Confirmada','UNID-SECRETA-B','DEST-SECRETO-B','solb@teste6.invalid','08:00'),
   (sB,'2030-05-11','2030-05-09 12:00-03',5,'Cancelada','UNID-SECRETA-B','DEST-SECRETO-B','solb@teste6.invalid','08:00'),
   (sB,'2030-05-12','2030-05-02 12:00-03',7,'Desprezado','UNID-SECRETA-B','DEST-SECRETO-B','solb@teste6.invalid','08:00'),
   (sC,'2030-05-10','2030-05-08 12:00-03',20,'Confirmada','UNID-SECRETA-C','DEST-SECRETO-C','x@teste6.invalid','08:00'),
   (sC,'2030-06-20','2030-06-01 12:00-03',3,'Pendente','UNID-SECRETA-C','DEST-SECRETO-C','x@teste6.invalid','08:00'),
   (sD,'2030-05-10','2030-05-01 12:00-03',40,'Confirmada','UNID-SECRETA-D','DEST-SECRETO-D','y@teste6.invalid','08:00');

  -- Admin B SEM liberacao: nao ve comparacao; so a propria aparece
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admB::text,'email','admb@teste6.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.tenho_comparacao_secretarias() THEN RAISE EXCEPTION 'FALHA: sem liberacao deveria ser falso'; END IF; n:=n+1;
  j := public.comparar_secretarias('2030-05-01','2030-05-31');
  RESET ROLE;
  IF jsonb_array_length(j) <> 1 OR (j->0->>'secretaria_id')::int <> sB OR (j->0->>'propria')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'FALHA: sem liberacao so a propria'; END IF; n:=n+1;
  IF (j->0->>'viagens')::int <> 3 OR (j->0->>'pessoas')::int <> 22 OR (j->0->>'canceladas')::int <> 1 OR (j->0->>'desprezadas')::int <> 1 THEN RAISE EXCEPTION 'FALHA: totais da propria %', j->0; END IF; n:=n+1;
  IF (j->0->>'antecedencia_media')::numeric <> 5.7 THEN RAISE EXCEPTION 'FALHA: antecedencia %', j->0->>'antecedencia_media'; END IF; n:=n+1;

  -- Libera B -> C (somente C; D continua oculta)
  INSERT INTO public.secretaria_relatorios(secretaria_id, ver_secretaria_id) VALUES (sB, sC);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admB::text,'email','admb@teste6.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT public.tenho_comparacao_secretarias() THEN RAISE EXCEPTION 'FALHA: com liberacao deveria ser verdadeiro'; END IF; n:=n+1;
  j := public.comparar_secretarias('2030-05-01','2030-05-31');
  RESET ROLE;
  IF jsonb_array_length(j) <> 2 THEN RAISE EXCEPTION 'FALHA: esperava propria + C, veio %', jsonb_array_length(j); END IF; n:=n+1;
  IF (j->0->>'propria')::boolean IS NOT TRUE OR (j->1->>'secretaria_id')::int <> sC THEN RAISE EXCEPTION 'FALHA: ordem/identidade'; END IF; n:=n+1;
  IF (j->1->>'viagens')::int <> 1 OR (j->1->>'pessoas')::int <> 20 THEN RAISE EXCEPTION 'FALHA: periodo de C (so maio) %', j->1; END IF; n:=n+1;
  IF j::text ILIKE '%UNID-SECRETA%' OR j::text ILIKE '%DEST-SECRETO%' OR j::text ILIKE '%teste6.invalid%' THEN RAISE EXCEPTION 'FALHA: vazou unidade/destino/e-mail'; END IF; n:=n+1;
  FOR k IN SELECT jsonb_object_keys(j->1) LOOP
    IF k NOT IN ('secretaria_id','nome','sigla','propria','viagens','pessoas','canceladas','desprezadas','antecedencia_media') THEN RAISE EXCEPTION 'FALHA: campo inesperado %', k; END IF;
  END LOOP; n:=n+1;
  -- liberacao nao e reciproca: C nao ve B
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admC::text,'email','admc@teste6.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.tenho_comparacao_secretarias() THEN RAISE EXCEPTION 'FALHA: liberacao nao e reciproca'; END IF; n:=n+1;
  j := public.comparar_secretarias('2030-05-01','2030-05-31');
  RESET ROLE;
  IF jsonb_array_length(j) <> 1 OR (j->0->>'secretaria_id')::int <> sC THEN RAISE EXCEPTION 'FALHA: C viu outra secretaria'; END IF; n:=n+1;
  -- secretaria liberada e desativada some
  UPDATE public.secretarias SET ativo=false WHERE id=sC;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admB::text,'email','admb@teste6.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  j := public.comparar_secretarias('2030-05-01','2030-05-31');
  IF public.tenho_comparacao_secretarias() THEN RAISE EXCEPTION 'FALHA: so liberada inativa deveria ocultar a aba'; END IF; n:=n+1;
  RESET ROLE;
  IF jsonb_array_length(j) <> 1 THEN RAISE EXCEPTION 'FALHA: inativa apareceu'; END IF; n:=n+1;
  UPDATE public.secretarias SET ativo=true WHERE id=sC;
  -- solicitante e anonimo nao podem
  PERFORM set_config('request.jwt.claims', json_build_object('sub',solB::text,'email','solb@teste6.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.tenho_comparacao_secretarias() THEN RAISE EXCEPTION 'FALHA: solicitante pode comparar'; END IF; n:=n+1;
  BEGIN PERFORM public.comparar_secretarias('2030-05-01','2030-05-31'); RESET ROLE; RAISE EXCEPTION 'FALHA: solicitante executou';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  BEGIN PERFORM public.comparar_secretarias('2030-05-01','2030-05-31'); RESET ROLE; RAISE EXCEPTION 'FALHA: anonimo executou';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  -- superadmin: ve todas as ativas
  SELECT id INTO supa FROM public.profiles WHERE superadmin AND tipo='admin' LIMIT 1;
  IF supa IS NOT NULL THEN
    PERFORM set_config('request.jwt.claims', json_build_object('sub',supa::text,'email','x','role','authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    j := public.comparar_secretarias('2030-05-01','2030-05-31');
    RESET ROLE;
    IF jsonb_array_length(j) < 4 THEN RAISE EXCEPTION 'FALHA: superadmin deveria ver todas (%)', jsonb_array_length(j); END IF; n:=n+1;
  END IF;
  RAISE EXCEPTION 'OK_TESTE';
 EXCEPTION WHEN OTHERS THEN msg := SQLERRM;
 END;
 IF msg = 'OK_TESTE' THEN INSERT INTO _resultado_teste VALUES ('ETAPA 6 OK (' || n || ' verificacoes). Nada foi gravado.');
 ELSE INSERT INTO _resultado_teste VALUES (msg); END IF;
END $$;
SELECT resultado FROM _resultado_teste;
