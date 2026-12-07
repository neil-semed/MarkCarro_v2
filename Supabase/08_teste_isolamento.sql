-- ============================================================================
-- MARKCARRO - 08 TESTE (rode DEPOIS do 08_veiculos_condutor.sql)
-- Tudo e desfeito ao final. Resultado: "ETAPA 8 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);
DO $$
DECLARE n integer := 0; msg text; sB integer; sD integer; vB integer; vD integer; j jsonb; c integer;
  adminB uuid := '00000000-0000-0000-0000-00000f080001';
  adminD uuid := '00000000-0000-0000-0000-00000f080002';
  condB  uuid := '00000000-0000-0000-0000-00000f080003';
  condB2 uuid := '00000000-0000-0000-0000-00000f080004';
BEGIN
 BEGIN
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE B8','TB8') RETURNING id INTO sB;
  INSERT INTO public.secretarias(nome, sigla, gestora_frota) VALUES ('TESTE DVTI8','TD8', true) RETURNING id INTO sD;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (adminB,'adminb@teste8.invalid'),(adminD,'admind@teste8.invalid'),(condB,'condb@teste8.invalid'),(condB2,'condb2@teste8.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (adminB,'admin','Admin B','adminb@teste8.invalid',sB),(adminD,'admin','Admin D','admind@teste8.invalid',sD),
    (condB,'condutor','Zeca Condutor','condb@teste8.invalid',sB),(condB2,'condutor','Ana Condutora','condb2@teste8.invalid',sB)
    ON CONFLICT (id) DO UPDATE SET tipo=EXCLUDED.tipo, secretaria_id=EXCLUDED.secretaria_id, nome=EXCLUDED.nome;
  UPDATE public.profiles SET situacao_conta='aprovado', ativo=true WHERE email LIKE '%@teste8.invalid';
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO public.veiculos(placa, modelo, tipo, secretaria_id, gestora_id) VALUES ('TST8B01','Van teste','Van',sB,sD) RETURNING id INTO vB;
  INSERT INTO public.veiculos(placa, modelo, tipo, secretaria_id, gestora_id) VALUES ('TST8D02','Carro vazio','Carro',sD,sD) RETURNING id INTO vD;
  UPDATE public.profiles SET veiculo_id = vB WHERE id IN (condB, condB2);

  -- gestora de frota: ve os nomes, ordenados, e a contagem continua igual
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email','admind@teste8.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT x INTO j FROM public.listar_frota_gestao() x WHERE x->>'placa' = 'TST8B01';
  RESET ROLE;
  IF j IS NULL THEN RAISE EXCEPTION 'FALHA: gestora nao viu o veiculo'; END IF; n:=n+1;
  IF j->'condutor_nomes' <> '["Ana Condutora","Zeca Condutor"]'::jsonb THEN RAISE EXCEPTION 'FALHA: nomes errados: %', j->'condutor_nomes'; END IF; n:=n+1;
  IF (j->>'condutores')::int <> 2 THEN RAISE EXCEPTION 'FALHA: contagem mudou'; END IF; n:=n+1;
  IF NOT (j ? 'placa' AND j ? 'modelo' AND j ? 'secretaria_sigla' AND j ? 'cooperativa_nome' AND j ? 'ativo') THEN RAISE EXCEPTION 'FALHA: campos antigos sumiram'; END IF; n:=n+1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email','admind@teste8.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT x INTO j FROM public.listar_frota_gestao() x WHERE x->>'placa' = 'TST8D02';
  RESET ROLE;
  IF j->'condutor_nomes' <> '[]'::jsonb THEN RAISE EXCEPTION 'FALHA: veiculo sem condutor deveria vir com lista vazia'; END IF; n:=n+1;

  -- condutor inativo nao aparece
  UPDATE public.profiles SET ativo = false WHERE id = condB2;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email','admind@teste8.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT x INTO j FROM public.listar_frota_gestao() x WHERE x->>'placa' = 'TST8B01';
  RESET ROLE;
  IF j->'condutor_nomes' <> '["Zeca Condutor"]'::jsonb THEN RAISE EXCEPTION 'FALHA: condutor inativo apareceu: %', j->'condutor_nomes'; END IF; n:=n+1;

  -- Admin comum continua sem acesso
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB::text,'email','adminb@teste8.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.listar_frota_gestao(); RESET ROLE; RAISE EXCEPTION 'FALHA: Admin comum acessou a lista da frota';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  -- anonimo sem acesso
  BEGIN SET LOCAL ROLE anon; PERFORM public.listar_frota_gestao(); RESET ROLE; RAISE EXCEPTION 'FALHA: anonimo acessou a frota';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  RAISE EXCEPTION 'OK_ROLLBACK %', n;
 EXCEPTION WHEN OTHERS THEN
  msg := SQLERRM;
  IF msg LIKE 'OK_ROLLBACK %' THEN INSERT INTO _resultado_teste VALUES ('ETAPA 8 OK (' || substr(msg, 13) || ' verificacoes). Nada foi gravado.');
  ELSE INSERT INTO _resultado_teste VALUES (CASE WHEN msg LIKE 'FALHA%' THEN msg ELSE 'FALHA: ' || msg END); END IF;
 END;
END $$;
SELECT resultado FROM _resultado_teste;
