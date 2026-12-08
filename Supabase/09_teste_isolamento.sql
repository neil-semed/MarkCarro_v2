-- ============================================================================
-- MARKCARRO - 09 TESTE (rode DEPOIS do 09_painel_frota.sql)
-- Tudo e desfeito ao final. Resultado: "ETAPA 9 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);
DO $$
DECLARE n integer := 0; msg text; sB integer; sC integer; sD integer; vB integer; vC integer; vD integer; j jsonb; c integer;
  sup   uuid := '00000000-0000-0000-0000-00000f090001';
  adminD uuid := '00000000-0000-0000-0000-00000f090002';
  adminB uuid := '00000000-0000-0000-0000-00000f090003';
  condB  uuid := '00000000-0000-0000-0000-00000f090004';
  condD  uuid := '00000000-0000-0000-0000-00000f090005';
  condC  uuid := '00000000-0000-0000-0000-00000f090006';
  em_sup text := 'sup@teste9.invalid'; em_d text := 'admind@teste9.invalid'; em_b text := 'adminb@teste9.invalid';
BEGIN
 BEGIN
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE B9','TB9') RETURNING id INTO sB;
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE C9','TC9') RETURNING id INTO sC;
  INSERT INTO public.secretarias(nome, sigla, gestora_frota) VALUES ('TESTE DVTI9','TD9', true) RETURNING id INTO sD;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (sup,em_sup),(adminD,em_d),(adminB,em_b),(condB,'condb@teste9.invalid'),(condD,'condd@teste9.invalid'),(condC,'condc@teste9.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id,superadmin) VALUES
    (sup,'admin','Super 9',em_sup,sD,true),(adminD,'admin','Admin D9',em_d,sD,false),(adminB,'admin','Admin B9',em_b,sB,false),
    (condB,'condutor','Bia Condutora','condb@teste9.invalid',sB,false),(condD,'condutor','Dani Condutora','condd@teste9.invalid',sD,false),
    (condC,'condutor','Caio Condutor','condc@teste9.invalid',sC,false)
    ON CONFLICT (id) DO UPDATE SET tipo=EXCLUDED.tipo, secretaria_id=EXCLUDED.secretaria_id, nome=EXCLUDED.nome, superadmin=EXCLUDED.superadmin;
  UPDATE public.profiles SET situacao_conta='aprovado', ativo=true, telefone='(11) 90000-0000', cnh='123456' WHERE email LIKE '%@teste9.invalid';
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO public.veiculos(placa, modelo, tipo, secretaria_id, gestora_id) VALUES ('TST9B01','Van B','Van',sB,sD) RETURNING id INTO vB;
  INSERT INTO public.veiculos(placa, modelo, tipo, secretaria_id, gestora_id) VALUES ('TST9C01','Van C','Van',sC,sD) RETURNING id INTO vC;
  INSERT INTO public.veiculos(placa, modelo, tipo, secretaria_id, gestora_id) VALUES ('TST9D01','Carro D','Carro',sD,sD) RETURNING id INTO vD;

  -- ===== DVTI (sem a permissao): ve todos, edita so os da propria secretaria =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO c FROM public.listar_condutores_frota() x WHERE x->>'nome' IN ('Bia Condutora','Dani Condutora','Caio Condutor');
  SELECT x INTO j FROM public.listar_condutores_frota() x WHERE x->>'nome' = 'Bia Condutora';
  RESET ROLE;
  IF c <> 3 THEN RAISE EXCEPTION 'FALHA: DVTI nao ve condutores de todas as secretarias (%)', c; END IF; n:=n+1;
  IF (j->>'editavel')::boolean THEN RAISE EXCEPTION 'FALHA: DVTI sem permissao ve condutor de outra secretaria como editavel'; END IF; n:=n+1;
  IF j->>'telefone' IS NOT NULL OR j->>'cnh' IS NOT NULL OR j->>'email' IS NOT NULL THEN RAISE EXCEPTION 'FALHA: dados sensiveis vazaram para quem nao pode editar: %', j; END IF; n:=n+1;
  IF j->>'secretaria_sigla' <> 'TB9' THEN RAISE EXCEPTION 'FALHA: sigla errada'; END IF; n:=n+1;

  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT x INTO j FROM public.listar_condutores_frota() x WHERE x->>'nome' = 'Dani Condutora';
  RESET ROLE;
  IF NOT (j->>'editavel')::boolean OR j->>'telefone' <> '(11) 90000-0000' OR j->>'cnh' <> '123456' THEN RAISE EXCEPTION 'FALHA: DVTI nao ve os dados completos do proprio condutor: %', j; END IF; n:=n+1;

  -- edita o proprio condutor
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.salvar_condutor_frota(condD, jsonb_build_object('nome','Dani Editada','telefone','(11) 98888-7777','categoria','D','cnh','999','validade_cnh','2030-01-31','veiculo_id',vD,'ativo',true));
  RESET ROLE;
  IF (SELECT nome||telefone||categoria||cnh||validade_cnh::text FROM public.profiles WHERE id=condD) <> 'Dani Editada(11) 98888-7777D9992030-01-31' THEN RAISE EXCEPTION 'FALHA: edicao do proprio condutor nao gravou'; END IF; n:=n+1;
  IF (SELECT veiculo_id FROM public.profiles WHERE id=condD) <> vD OR (SELECT placa FROM public.profiles WHERE id=condD) <> 'TST9D01' THEN RAISE EXCEPTION 'FALHA: veiculo do condutor nao vinculou/sincronizou'; END IF; n:=n+1;

  -- tira o veiculo
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.salvar_condutor_frota(condD, jsonb_build_object('nome','Dani Editada','veiculo_id',NULL));
  RESET ROLE;
  IF (SELECT veiculo_id FROM public.profiles WHERE id=condD) IS NOT NULL THEN RAISE EXCEPTION 'FALHA: nao desvinculou o veiculo'; END IF; n:=n+1;

  -- veiculo de outra secretaria no condutor: recusado
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_condutor_frota(condD, jsonb_build_object('nome','X','veiculo_id',vB)); RESET ROLE; RAISE EXCEPTION 'FALHA: aceitou veiculo de outra secretaria';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  -- nome vazio: recusado
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_condutor_frota(condD, jsonb_build_object('nome','  ')); RESET ROLE; RAISE EXCEPTION 'FALHA: aceitou nome vazio';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  -- edita condutor de OUTRA secretaria: recusado
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_condutor_frota(condB, jsonb_build_object('nome','Invadido')); RESET ROLE; RAISE EXCEPTION 'FALHA: DVTI sem permissao editou condutor de outra secretaria';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  IF (SELECT nome FROM public.profiles WHERE id=condB) <> 'Bia Condutora' THEN RAISE EXCEPTION 'FALHA: nome mudou mesmo recusado'; END IF; n:=n+1;

  -- DVTI nao liga a propria permissao
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.definir_frota_edita_outras(sD, true); RESET ROLE; RAISE EXCEPTION 'FALHA: DVTI ligou a propria permissao';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  IF (SELECT frota_edita_outras FROM public.secretarias WHERE id=sD) THEN RAISE EXCEPTION 'FALHA: permissao ligou sozinha'; END IF; n:=n+1;

  -- ===== superadmin liga a permissao =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub',sup::text,'email',em_sup,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.definir_frota_edita_outras(sD, true);
  BEGIN PERFORM public.definir_frota_edita_outras(sB, true); RESET ROLE; RAISE EXCEPTION 'FALHA: ligou permissao em secretaria que nao e gestora';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  IF NOT (SELECT frota_edita_outras FROM public.secretarias WHERE id=sD) THEN RAISE EXCEPTION 'FALHA: superadmin nao ligou a permissao'; END IF; n:=n+1;

  -- agora o DVTI edita condutor de outra secretaria, e ve os dados completos
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT x INTO j FROM public.listar_condutores_frota() x WHERE x->>'nome' = 'Bia Condutora';
  RESET ROLE;
  IF NOT (j->>'editavel')::boolean OR j->>'cnh' <> '123456' THEN RAISE EXCEPTION 'FALHA: com permissao o DVTI deveria ver/editar: %', j; END IF; n:=n+1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.salvar_condutor_frota(condB, jsonb_build_object('nome','Bia Editada','veiculo_id',vB));
  RESET ROLE;
  IF (SELECT nome FROM public.profiles WHERE id=condB) <> 'Bia Editada' OR (SELECT veiculo_id FROM public.profiles WHERE id=condB) <> vB THEN RAISE EXCEPTION 'FALHA: edicao com permissao nao gravou'; END IF; n:=n+1;

  -- ===== superadmin edita qualquer um =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub',sup::text,'email',em_sup,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.salvar_condutor_frota(condC, jsonb_build_object('nome','Caio Editado','categoria','B','veiculo_id',vC));
  RESET ROLE;
  IF (SELECT nome FROM public.profiles WHERE id=condC) <> 'Caio Editado' THEN RAISE EXCEPTION 'FALHA: superadmin nao editou'; END IF; n:=n+1;

  -- ===== desliga: volta ao padrao =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub',sup::text,'email',em_sup,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.definir_frota_edita_outras(sD, false);
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD::text,'email',em_d,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_condutor_frota(condB, jsonb_build_object('nome','De novo')); RESET ROLE; RAISE EXCEPTION 'FALHA: permissao desligada mas ainda editou';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  -- ===== Admin comum e anonimo: sem acesso =====
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB::text,'email',em_b,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.listar_condutores_frota(); RESET ROLE; RAISE EXCEPTION 'FALHA: Admin comum listou condutores da frota';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB::text,'email',em_b,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_condutor_frota(condB, jsonb_build_object('nome','Hack')); RESET ROLE; RAISE EXCEPTION 'FALHA: Admin comum salvou condutor da frota';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN SET LOCAL ROLE anon; PERFORM public.listar_condutores_frota(); RESET ROLE; RAISE EXCEPTION 'FALHA: anonimo listou condutores';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN SET LOCAL ROLE anon; PERFORM public.salvar_condutor_frota(condB, '{"nome":"x"}'::jsonb); RESET ROLE; RAISE EXCEPTION 'FALHA: anonimo salvou condutor';
  EXCEPTION WHEN OTHERS THEN RESET ROLE; IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  RAISE EXCEPTION 'OK_ROLLBACK %', n;
 EXCEPTION WHEN OTHERS THEN
  msg := SQLERRM;
  IF msg LIKE 'OK_ROLLBACK %' THEN INSERT INTO _resultado_teste VALUES ('ETAPA 9 OK (' || substr(msg, 13) || ' verificacoes). Nada foi gravado.');
  ELSE INSERT INTO _resultado_teste VALUES (CASE WHEN msg LIKE 'FALHA%' THEN msg ELSE 'FALHA: ' || msg END); END IF;
 END;
END $$;
SELECT resultado FROM _resultado_teste;
