-- ============================================================================
-- MARKCARRO - 04 TESTE (rode DEPOIS do 04_contas.sql)
-- Cria, so durante o teste, secretarias e usuarios falsos, simula cadastro e login e confere
-- a aprovacao de contas. TUDO e desfeito ao final: nada fica gravado.
-- Resultado: uma unica linha "ETAPA 4 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);

DO $$
DECLARE
  n integer := 0; r bigint; msg text; t text; j jsonb;
  sB integer; sX integer;
  adminB uuid := '00000000-0000-0000-0000-00000e000001';
  pend1  uuid := '00000000-0000-0000-0000-00000e000002';
  pend2  uuid := '00000000-0000-0000-0000-00000e000003';
  pendX  uuid := '00000000-0000-0000-0000-00000e000004';
  criado uuid := '00000000-0000-0000-0000-00000e000005';
  pend3  uuid := '00000000-0000-0000-0000-00000e000006';
  neil uuid;
BEGIN
 BEGIN
  SELECT id INTO neil FROM public.profiles WHERE superadmin LIMIT 1;
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE B','TSB') RETURNING id INTO sB;
  INSERT INTO public.secretarias(nome, sigla, ativo) VALUES ('TESTE INATIVA','TSX', false) RETURNING id INTO sX;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (adminB,'adminb@teste4.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (adminB,'admin','Admin B','adminb@teste4.invalid',sB)
    ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sB, situacao_conta='aprovado', ativo=true;
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,origem,destino,secretaria_id)
    VALUES ('x@teste4.invalid', current_date+1, '08:00', 'A', 'B', sB);

  -- ---------- cadastro pela tela (gatilho do banco) ----------
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
    (pend1,'p1@teste4.invalid', json_build_object('tipo','solicitante','nome','P1','secretaria_id',sB)::jsonb),
    (pend2,'p2@teste4.invalid', json_build_object('tipo','condutor','nome','P2','secretaria_id',sB)::jsonb),
    (pendX,'px@teste4.invalid', json_build_object('tipo','admin','nome','PX','secretaria_id',sX)::jsonb),
    (pend3,'p3@teste4.invalid', json_build_object('tipo','solicitante','nome','P3','secretaria_id',1)::jsonb);
  IF (SELECT situacao_conta||ativo||secretaria_id||tipo FROM public.profiles WHERE id=pend1) IS DISTINCT FROM 'pendentefalse'||sB||'solicitante' THEN RAISE EXCEPTION 'FALHA: cadastro novo nao ficou pendente na secretaria escolhida'; END IF; n:=n+1;
  IF (SELECT tipo FROM public.profiles WHERE id=pend2) <> 'condutor' OR (SELECT situacao_conta FROM public.profiles WHERE id=pend2) <> 'pendente' THEN RAISE EXCEPTION 'FALHA: condutor nao ficou pendente'; END IF; n:=n+1;
  IF (SELECT tipo FROM public.profiles WHERE id=pendX) <> 'solicitante' THEN RAISE EXCEPTION 'FALHA: cadastro conseguiu virar admin'; END IF; n:=n+1;
  IF (SELECT secretaria_id FROM public.profiles WHERE id=pendX) = sX THEN RAISE EXCEPTION 'FALHA: cadastro em secretaria desativada'; END IF; n:=n+1;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE situacao_conta <> 'aprovado' AND id NOT IN (pend1,pend2,pendX,pend3)) THEN RAISE EXCEPTION 'FALHA: conta antiga ficou sem aprovacao'; END IF; n:=n+1;

  -- ---------- pendente: sem acesso a nada ----------
  PERFORM set_config('request.jwt.claim.sub', (pend1)::text, true);
  PERFORM set_config('request.jwt.claim.email', 'p1@teste4.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',(pend1)::text,'email','p1@teste4.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes;    IF r<>0 THEN RAISE EXCEPTION 'FALHA: pendente ve solicitacoes (%)', r; END IF; n:=n+1;
  IF public.minha_secretaria() IS NOT NULL THEN RAISE EXCEPTION 'FALHA: pendente tem secretaria ativa'; END IF; n:=n+1;
  j := public.minha_situacao_conta();
  IF j->>'situacao' <> 'pendente' OR j->>'secretaria_nome' <> 'TSB' THEN RAISE EXCEPTION 'FALHA: minha_situacao_conta %', j; END IF; n:=n+1;
  UPDATE public.profiles SET situacao_conta='aprovado', ativo=true WHERE id=pend1;
  IF (SELECT situacao_conta||ativo FROM public.profiles WHERE id=pend1) <> 'pendentefalse' THEN RAISE EXCEPTION 'FALHA: pendente se auto-aprovou'; END IF; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(pend1,'aprovar'); RAISE EXCEPTION 'FALHA: pendente aprovou a si mesmo';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  IF (SELECT count(*) FROM public.listar_cadastros_pendentes()) <> 0 OR public.contar_cadastros_pendentes() <> 0 THEN RAISE EXCEPTION 'FALHA: pendente ve lista de pendentes'; END IF; n:=n+1;
  RESET ROLE;

  -- ---------- Admin da secretaria B ----------
  PERFORM set_config('request.jwt.claim.sub', (adminB)::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste4.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',(adminB)::text,'email','adminb@teste4.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.listar_cadastros_pendentes();
  IF r <> 2 THEN RAISE EXCEPTION 'FALHA: admin B deveria ver 2 pendentes e viu %', r; END IF; n:=n+1;
  IF public.contar_cadastros_pendentes() <> 2 THEN RAISE EXCEPTION 'FALHA: contador do admin B'; END IF; n:=n+1;
  IF EXISTS (SELECT 1 FROM public.listar_cadastros_pendentes() x WHERE (x->>'secretaria_id')::int <> sB) THEN RAISE EXCEPTION 'FALHA: admin B ve pendente de outra secretaria'; END IF; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(pend3,'aprovar'); RAISE EXCEPTION 'FALHA: admin B aprovou cadastro de outra secretaria';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(neil,'recusar'); RAISE EXCEPTION 'FALHA: admin mexeu no superadmin';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(pend1,'xyz'); RAISE EXCEPTION 'FALHA: decisao invalida aceita';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  PERFORM public.decidir_cadastro(pend1,'aprovar');
  IF (SELECT situacao_conta||ativo FROM public.profiles WHERE id=pend1) <> 'aprovadotrue' THEN RAISE EXCEPTION 'FALHA: aprovar nao liberou'; END IF; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(pend1,'aprovar'); RAISE EXCEPTION 'FALHA: aprovou duas vezes';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  PERFORM public.decidir_cadastro(pend2,'recusar');
  IF (SELECT situacao_conta||ativo FROM public.profiles WHERE id=pend2) <> 'recusadofalse' THEN RAISE EXCEPTION 'FALHA: recusar nao bloqueou'; END IF; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(pend2,'aprovar'); RAISE EXCEPTION 'FALHA: aprovou recusado sem reabrir';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  UPDATE public.profiles SET ativo=true WHERE id=pend2;
  IF (SELECT ativo FROM public.profiles WHERE id=pend2) THEN RAISE EXCEPTION 'FALHA: admin ativou recusado por UPDATE direto'; END IF; n:=n+1;
  PERFORM public.decidir_cadastro(pend2,'reabrir');
  IF (SELECT situacao_conta FROM public.profiles WHERE id=pend2) <> 'pendente' THEN RAISE EXCEPTION 'FALHA: reabrir'; END IF; n:=n+1;
  PERFORM public.decidir_cadastro(pend2,'recusar');
  -- conta criada por Admin: nasce pendente pelo gatilho e o admin_upsert_perfil aprova na secretaria dele
  RESET ROLE;
  INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES (criado,'criado@teste4.invalid', json_build_object('tipo','solicitante','nome','Criado','secretaria_id',sB)::jsonb);
  PERFORM set_config('request.jwt.claim.sub', (adminB)::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste4.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',(adminB)::text,'email','adminb@teste4.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.admin_upsert_perfil(criado, json_build_object('tipo','solicitante','email','criado@teste4.invalid','nome','Criado','secretaria_id',1)::jsonb);
  IF (SELECT situacao_conta||ativo||secretaria_id FROM public.profiles WHERE id=criado) <> 'aprovadotrue'||sB THEN RAISE EXCEPTION 'FALHA: conta criada por Admin nao nasceu aprovada na secretaria dele'; END IF; n:=n+1;
  RESET ROLE;

  -- ---------- aprovado: passa a enxergar a secretaria ----------
  PERFORM set_config('request.jwt.claim.sub', (pend1)::text, true);
  PERFORM set_config('request.jwt.claim.email', 'p1@teste4.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',(pend1)::text,'email','p1@teste4.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.minha_secretaria() IS DISTINCT FROM sB THEN RAISE EXCEPTION 'FALHA: aprovado sem secretaria ativa'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE email_solicitante='x@teste4.invalid';
  IF r<>1 THEN RAISE EXCEPTION 'FALHA: aprovado nao ve viagens do dia da secretaria (%)', r; END IF; n:=n+1;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', (pend2)::text, true);
  PERFORM set_config('request.jwt.claim.email', 'p2@teste4.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',(pend2)::text,'email','p2@teste4.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF public.minha_secretaria() IS NOT NULL THEN RAISE EXCEPTION 'FALHA: recusado tem secretaria'; END IF; n:=n+1;
  IF public.minha_situacao_conta()->>'situacao' <> 'recusado' THEN RAISE EXCEPTION 'FALHA: situacao do recusado'; END IF; n:=n+1;
  RESET ROLE;

  -- ---------- superadmin ----------
  PERFORM set_config('request.jwt.claim.sub', (neil)::text, true);
  PERFORM set_config('request.jwt.claim.email', (SELECT email FROM public.profiles WHERE id=neil), true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',(neil)::text,'email',(SELECT email FROM public.profiles WHERE id=neil),'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.listar_cadastros_pendentes() x WHERE (x->>'secretaria_id')::int = 1;
  IF r < 1 THEN RAISE EXCEPTION 'FALHA: superadmin nao ve pendentes de outra secretaria'; END IF; n:=n+1;
  PERFORM public.decidir_cadastro(pend3,'aprovar');
  IF (SELECT situacao_conta FROM public.profiles WHERE id=pend3) <> 'aprovado' THEN RAISE EXCEPTION 'FALHA: superadmin nao aprovou'; END IF; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(neil,'recusar'); RAISE EXCEPTION 'FALHA: superadmin recusou a si mesmo';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  -- ---------- visitante sem login ----------
  PERFORM set_config('request.jwt.claim.sub', ('')::text, true);
  PERFORM set_config('request.jwt.claim.email', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',('')::text,'email','','role','anon')::text, true);
  SET LOCAL ROLE anon;
  SELECT count(*) INTO r FROM public.listar_secretarias_publicas() WHERE id = sX;
  IF r<>0 THEN RAISE EXCEPTION 'FALHA: lista publica mostra secretaria desativada'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.listar_secretarias_publicas() WHERE id = sB;
  IF r<>1 THEN RAISE EXCEPTION 'FALHA: lista publica nao mostra secretaria ativa'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles; IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante ve perfis'; END IF; n:=n+1;
  IF (SELECT count(*) FROM public.listar_cadastros_pendentes()) <> 0 OR public.contar_cadastros_pendentes() <> 0 THEN RAISE EXCEPTION 'FALHA: visitante ve pendentes'; END IF; n:=n+1;
  BEGIN PERFORM public.decidir_cadastro(pend3,'recusar'); RAISE EXCEPTION 'FALHA: visitante decidiu cadastro';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  RAISE EXCEPTION 'OK_TESTE';
 EXCEPTION WHEN OTHERS THEN
  msg := SQLERRM;
 END;
 IF msg = 'OK_TESTE' THEN
   INSERT INTO _resultado_teste VALUES ('ETAPA 4 OK (' || n || ' verificacoes). Nada foi gravado.');
 ELSE
   INSERT INTO _resultado_teste VALUES (msg);
 END IF;
END $$;

SELECT resultado FROM _resultado_teste;
