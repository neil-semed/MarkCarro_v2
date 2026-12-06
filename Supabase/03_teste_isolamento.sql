-- ============================================================================
-- MARKCARRO - 03 TESTE (rode DEPOIS do 03_frota_cooperativas_locais.sql)
-- Cria, so durante o teste, 2 secretarias falsas (uma "gestora de frota") e usuarios falsos,
-- simula o login deles e confere: Ver mapa, cooperativas espelhadas, veiculos, DVTI e designacoes.
-- TUDO e desfeito ao final: nada fica gravado.
-- Resultado: uma unica linha "ETAPA 3 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);

DO $$
DECLARE
  n integer := 0; v integer; r bigint; msg text; t text;
  sB integer; sD integer;
  adminB uuid := '00000000-0000-0000-0000-00000b000001';
  condB  uuid := '00000000-0000-0000-0000-00000b000003';
  adminD uuid := '00000000-0000-0000-0000-00000d000001';
  condD  uuid := '00000000-0000-0000-0000-00000d000002';
  neil uuid; admr uuid; admr_em text;
  v1 integer; v2 integer; v3 integer; amanha date := current_date + 1; d integer;
BEGIN
 BEGIN
  -- ---------- montagem ----------
  SELECT id INTO neil FROM public.profiles WHERE superadmin LIMIT 1;
  SELECT id, email INTO admr, admr_em FROM public.profiles WHERE tipo='admin' AND NOT superadmin AND secretaria_id=1 LIMIT 1;
  INSERT INTO public.secretarias(nome, sigla, tipos_veiculo) VALUES ('TESTE B','TSB', ARRAY['Carro','Van']) RETURNING id INTO sB;
  INSERT INTO public.secretarias(nome, sigla, gestora_frota) VALUES ('TESTE DVTI','TSD', true) RETURNING id INTO sD;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (adminB,'adminb@teste3.invalid'),(condB,'condb@teste3.invalid'),(adminD,'admind@teste3.invalid'),(condD,'condd@teste3.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id) VALUES (adminB,'admin','Admin B','adminb@teste3.invalid',sB),(adminD,'admin','Admin D','admind@teste3.invalid',sD),
    (condB,'condutor','Cond B','condb@teste3.invalid',sB),(condD,'condutor','Cond D','condd@teste3.invalid',sD)
    ON CONFLICT (id) DO UPDATE SET tipo=EXCLUDED.tipo, secretaria_id=EXCLUDED.secretaria_id, nome=EXCLUDED.nome;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='situacao_conta') THEN EXECUTE 'UPDATE public.profiles SET situacao_conta=''aprovado'', ativo=true WHERE email LIKE ''%.invalid'''; END IF;
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;

  -- ---------- Ver mapa (gatilho de endereco) ----------
  INSERT INTO public.locais(nome, endereco, secretaria_id) VALUES ('Escola Com End','Rua das Flores, 10',sB),('Escola Sem End',NULL,sB),('Escola Vazia','  ',sB);
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,origem,destino,secretaria_id)
    VALUES ('x@teste3.invalid', amanha, '08:00', 'Escola Com End', 'Escola Sem End', sB);
  SELECT origem_mapa INTO t FROM public.solicitacoes WHERE email_solicitante='x@teste3.invalid';
  IF t IS DISTINCT FROM 'Rua das Flores, 10' THEN RAISE EXCEPTION 'FALHA: origem da lista com endereco -> %', t; END IF; n:=n+1;
  IF (SELECT destino_mapa FROM public.solicitacoes WHERE email_solicitante='x@teste3.invalid') IS NOT NULL THEN RAISE EXCEPTION 'FALHA: local da lista sem endereco gerou botao'; END IF; n:=n+1;
  UPDATE public.solicitacoes SET destino='Escola Vazia' WHERE email_solicitante='x@teste3.invalid';
  IF (SELECT destino_mapa FROM public.solicitacoes WHERE email_solicitante='x@teste3.invalid') IS NOT NULL THEN RAISE EXCEPTION 'FALHA: endereco so com espacos gerou botao'; END IF; n:=n+1;
  UPDATE public.solicitacoes SET destino='Av. Brasil 100, Centro' WHERE email_solicitante='x@teste3.invalid';
  IF (SELECT destino_mapa FROM public.solicitacoes WHERE email_solicitante='x@teste3.invalid') IS DISTINCT FROM 'Av. Brasil 100, Centro' THEN RAISE EXCEPTION 'FALHA: Outro local digitado nao virou busca'; END IF; n:=n+1;
  UPDATE public.locais SET endereco='MUDOU' WHERE nome='Escola Com End' AND secretaria_id=sB;
  UPDATE public.solicitacoes SET status='Confirmada' WHERE email_solicitante='x@teste3.invalid';
  IF (SELECT origem_mapa FROM public.solicitacoes WHERE email_solicitante='x@teste3.invalid') <> 'Rua das Flores, 10' THEN RAISE EXCEPTION 'FALHA: endereco gravado no card mudou depois'; END IF; n:=n+1;
  -- solicitacoes antigas continuam sem botao
  IF EXISTS (SELECT 1 FROM public.solicitacoes WHERE secretaria_id=1 AND (origem_mapa IS NOT NULL OR destino_mapa IS NOT NULL)) THEN RAISE EXCEPTION 'FALHA: solicitacao antiga ganhou botao'; END IF; n:=n+1;

  -- ---------- cooperativas espelhadas ----------
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste3.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.cooperativas WHERE secretaria_id=1; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B ve cooperativa da SEMED sem espelho'; END IF; n:=n+1;
  BEGIN PERFORM public.compartilhar_cooperativa(1, ARRAY[sB]); RAISE EXCEPTION 'FALHA: admin B espelhou cooperativa';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.listar_cooperativas_compartilhamento(); RAISE EXCEPTION 'FALHA: admin B listou espelhamento';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub', neil::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',neil,'email','x','role','authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.email', (SELECT email FROM public.profiles WHERE id=neil), true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.listar_cooperativas_compartilhamento(); IF r < 4 THEN RAISE EXCEPTION 'FALHA: superadmin nao lista cooperativas'; END IF; n:=n+1;
  PERFORM public.compartilhar_cooperativa(1, ARRAY[sB, sD]);
  SELECT count(*) INTO r FROM public.cooperativa_secretarias WHERE cooperativa_id=1; IF r<>2 THEN RAISE EXCEPTION 'FALHA: espelho nao gravou (%)', r; END IF; n:=n+1;
  UPDATE public.cooperativas SET nome='Coop 1 editada' WHERE id=1; GET DIAGNOSTICS r = ROW_COUNT; IF r<>1 THEN RAISE EXCEPTION 'FALHA: superadmin nao edita cooperativa espelhada'; END IF; n:=n+1;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub', admr::text, true);
  PERFORM set_config('request.jwt.claim.email', admr_em, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admr,'email',admr_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  UPDATE public.cooperativas SET nome='HACK' WHERE id=1; GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: Admin da SEMED editou cooperativa espelhada'; END IF; n:=n+1;
  DELETE FROM public.cooperativas WHERE id=1; GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: Admin da SEMED excluiu cooperativa espelhada'; END IF; n:=n+1;
  UPDATE public.cooperativas SET nome='Coop 2 ok' WHERE id=2; GET DIAGNOSTICS r = ROW_COUNT; IF r<>1 THEN RAISE EXCEPTION 'FALHA: Admin da SEMED nao edita cooperativa nao espelhada'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.veiculos WHERE secretaria_id IS DISTINCT FROM 1; IF r<>0 THEN RAISE EXCEPTION 'FALHA: Admin da SEMED ve veiculo de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativa_secretarias WHERE cooperativa_id=1; IF r<>2 THEN RAISE EXCEPTION 'FALHA: secretaria dona nao ve os espelhos da cooperativa (%)', r; END IF; n:=n+1;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.cooperativas WHERE id=1; IF r<>1 THEN RAISE EXCEPTION 'FALHA: admin B nao ve cooperativa espelhada'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativa_secretarias; IF r<>1 THEN RAISE EXCEPTION 'FALHA: admin B ve espelhos de outras secretarias (%)', r; END IF; n:=n+1;
  UPDATE public.cooperativas SET nome='HACK' WHERE id=1; GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B editou cooperativa espelhada'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativas WHERE secretaria_id=1 AND id<>1; IF r<>0 THEN RAISE EXCEPTION 'FALHA: espelho vazou outras cooperativas'; END IF; n:=n+1;
  RESET ROLE;

  -- retirar secretaria com condutor vinculado e bloqueado
  UPDATE public.profiles SET cooperativa_id=1 WHERE id=condB;
  PERFORM set_config('request.jwt.claim.sub', neil::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',neil,'email','x','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.compartilhar_cooperativa(1, ARRAY[sD]); RAISE EXCEPTION 'FALHA: retirou secretaria com condutor vinculado';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;
  UPDATE public.profiles SET cooperativa_id=NULL WHERE id=condB;

  -- ---------- veiculos ----------
  -- admin B (nao gestora) nao cadastra nem distribui
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_veiculo(NULL, '{"placa":"AAA1A11","tipo":"Carro"}'::jsonb); RAISE EXCEPTION 'FALHA: admin comum cadastrou veiculo';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN INSERT INTO public.veiculos(placa,tipo,secretaria_id) VALUES ('BBB2B22','Carro',sB); RAISE EXCEPTION 'FALHA: admin comum inseriu veiculo direto';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END; n:=n+1;
  RESET ROLE;

  -- DVTI cadastra
  PERFORM set_config('request.jwt.claim.sub', adminD::text, true);
  PERFORM set_config('request.jwt.claim.email', 'admind@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD,'email','admind@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v1 := public.salvar_veiculo(NULL, '{"placa":"abc-1d23","modelo":"Spin","tipo":"Carro","capacidade":"7 lugares"}'::jsonb);
  v2 := public.salvar_veiculo(NULL, '{"placa":"VAN2E34","modelo":"Sprinter","tipo":"Van","capacidade":"15"}'::jsonb);
  v3 := public.salvar_veiculo(NULL, '{"placa":"BUS3F45","modelo":"Onibus","tipo":"Ônibus","capacidade":"44"}'::jsonb);
  IF (SELECT placa FROM public.veiculos WHERE id=v1) <> 'ABC-1D23' THEN RAISE EXCEPTION 'FALHA: placa nao padronizada'; END IF; n:=n+1;
  IF (SELECT capacidade FROM public.veiculos WHERE id=v1) <> 7 THEN RAISE EXCEPTION 'FALHA: capacidade nao extraida'; END IF; n:=n+1;
  BEGIN PERFORM public.salvar_veiculo(NULL, '{"placa":"ABC1D23","tipo":"Carro"}'::jsonb); RAISE EXCEPTION 'FALHA: placa duplicada aceita (sem hifen)';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id <> sD; IF r<>0 THEN RAISE EXCEPTION 'FALHA: DVTI ve solicitacoes de outras secretarias'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id <> sD;     IF r<>0 THEN RAISE EXCEPTION 'FALHA: DVTI ve pessoas de outras secretarias'; END IF; n:=n+1;
  IF public.mover_veiculos(ARRAY[v1, v2], sB) <> 2 THEN RAISE EXCEPTION 'FALHA: DVTI nao distribuiu veiculos'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.veiculos WHERE id IN (v1,v2,v3); IF r<>3 THEN RAISE EXCEPTION 'FALHA: DVTI nao ve os veiculos que gerencia (%)', r; END IF; n:=n+1;
  BEGIN PERFORM public.mover_veiculos(ARRAY[v3], sB); RAISE EXCEPTION 'FALHA: onibus foi para secretaria que nao usa onibus';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  -- admin B ve so os dele; liga condutor ao veiculo
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.veiculos; IF r<>2 THEN RAISE EXCEPTION 'FALHA: admin B ve % veiculos (esperado 2)', r; END IF; n:=n+1;
  UPDATE public.veiculos SET placa='HACK000' WHERE id=v1; GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B alterou veiculo direto'; END IF; n:=n+1;
  UPDATE public.profiles SET veiculo_id=v1 WHERE id=condB;
  SELECT placa INTO t FROM public.profiles WHERE id=condB; IF t <> 'ABC-1D23' THEN RAISE EXCEPTION 'FALHA: condutor nao herdou a placa (%)', t; END IF; n:=n+1;
  IF (SELECT capacidade FROM public.profiles WHERE id=condB) <> '7' OR (SELECT modelo FROM public.profiles WHERE id=condB) <> 'Spin' THEN RAISE EXCEPTION 'FALHA: condutor nao herdou modelo/capacidade'; END IF; n:=n+1;
  BEGIN UPDATE public.profiles SET veiculo_id=v3 WHERE id=condB; RAISE EXCEPTION 'FALHA: condutor ligado a veiculo de fora';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  UPDATE public.veiculos SET placa='NEW-9Z99' WHERE id=v1;
  IF (SELECT placa FROM public.profiles WHERE id=condB) <> 'NEW-9Z99' THEN RAISE EXCEPTION 'FALHA: troca de placa nao chegou ao condutor'; END IF; n:=n+1;

  -- mover com viagem futura e bloqueado; sem viagem libera e desvincula
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,condutor_ida,status,secretaria_id)
    VALUES ('y@teste3.invalid', amanha, '09:00', 'condb@teste3.invalid', 'Confirmada', sB);
  PERFORM set_config('request.jwt.claim.sub', adminD::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD,'email','admind@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.mover_veiculos(ARRAY[v1], NULL); RAISE EXCEPTION 'FALHA: moveu veiculo com viagem futura';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;
  UPDATE public.solicitacoes SET status='Cancelada' WHERE email_solicitante='y@teste3.invalid';
  SET LOCAL ROLE authenticated;
  IF public.mover_veiculos(ARRAY[v1], NULL) <> 1 THEN RAISE EXCEPTION 'FALHA: nao moveu veiculo sem viagens'; END IF; n:=n+1;
  RESET ROLE;
  IF (SELECT veiculo_id FROM public.profiles WHERE id=condB) IS NOT NULL OR (SELECT placa FROM public.profiles WHERE id=condB) IS NOT NULL THEN RAISE EXCEPTION 'FALHA: condutor continuou com veiculo que saiu da secretaria'; END IF; n:=n+1;

  -- ---------- designacao temporaria ----------
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.profiles WHERE id=condD; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B ve condutor do DVTI sem designacao'; END IF; n:=n+1;
  BEGIN PERFORM public.designar_condutor(condD, sB, amanha, amanha); RAISE EXCEPTION 'FALHA: admin comum designou condutor';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,condutor_ida,secretaria_id) VALUES ('z@teste3.invalid', amanha,'10:00','condd@teste3.invalid',sB); RAISE EXCEPTION 'FALHA: usou condutor de outra secretaria sem designacao';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub', adminD::text, true);
  PERFORM set_config('request.jwt.claim.email', 'admind@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD,'email','admind@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.designar_condutor(condD, sD, amanha, amanha); RAISE EXCEPTION 'FALHA: designou para a propria secretaria';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.designar_condutor(condD, sB, current_date - 1, amanha); RAISE EXCEPTION 'FALHA: designou no passado';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.designar_condutor(condD, sB, amanha + 1, amanha); RAISE EXCEPTION 'FALHA: periodo invertido aceito';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.designar_condutor(condB, sD, amanha, amanha); RAISE EXCEPTION 'FALHA: DVTI designou condutor de outra secretaria';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  d := public.designar_condutor(condD, sB, amanha, amanha);                        -- um unico dia
  BEGIN PERFORM public.designar_condutor(condD, 1, amanha, amanha + 2); RAISE EXCEPTION 'FALHA: designacao sobreposta aceita';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  n := n + 1;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.profiles WHERE id=condD; IF r<>1 THEN RAISE EXCEPTION 'FALHA: secretaria que recebe nao ve o condutor designado'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.listar_designacoes(); IF r<>1 THEN RAISE EXCEPTION 'FALHA: designacao nao aparece para quem recebe (%)', r; END IF; n:=n+1;
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,condutor_ida,secretaria_id) VALUES ('w@teste3.invalid', amanha,'11:00','condd@teste3.invalid',sB);
  n := n + 1;
  BEGIN INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,condutor_ida,secretaria_id) VALUES ('w2@teste3.invalid', amanha + 3,'11:00','condd@teste3.invalid',sB); RAISE EXCEPTION 'FALHA: condutor designado usado fora do periodo';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  SELECT count(*) INTO r FROM public.nomes_condutores_escalados() x WHERE x->>'email'='condd@teste3.invalid'; IF r<>1 THEN RAISE EXCEPTION 'FALHA: nome do condutor designado nao aparece na agenda'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id<>sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: designacao abriu solicitacoes de outra secretaria'; END IF; n:=n+1;
  BEGIN PERFORM public.cancelar_designacao(d); RAISE EXCEPTION 'FALHA: quem recebe cancelou a designacao';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  -- SEMED nao enxerga o condutor designado a B
  PERFORM set_config('request.jwt.claim.sub', admr::text, true);
  PERFORM set_config('request.jwt.claim.email', admr_em, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admr,'email',admr_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.profiles WHERE id=condD; IF r<>0 THEN RAISE EXCEPTION 'FALHA: terceira secretaria ve condutor designado'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.listar_designacoes(); IF r<>0 THEN RAISE EXCEPTION 'FALHA: terceira secretaria ve designacao'; END IF; n:=n+1;
  BEGIN PERFORM public.listar_frota_gestao(); RAISE EXCEPTION 'FALHA: Admin sem gestao listou frota'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.frota_base_km(); RAISE EXCEPTION 'FALHA: Admin sem gestao viu base de KM da frota';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  -- DVTI cancela; depois disso o condutor some para B
  PERFORM set_config('request.jwt.claim.sub', adminD::text, true);
  PERFORM set_config('request.jwt.claim.email', 'admind@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminD,'email','admind@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  IF jsonb_array_length(public.frota_base_km()->'condutores') < 1 OR jsonb_array_length(public.frota_base_km()->'designacoes') <> 1 THEN RAISE EXCEPTION 'FALHA: DVTI nao recebe base de KM da frota'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.listar_frota_gestao(); IF r <> 3 THEN RAISE EXCEPTION 'FALHA: DVTI ve % veiculos na gestao (esperado 3)', r; END IF; n:=n+1;
  PERFORM public.cancelar_designacao(d);
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste3.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.profiles WHERE id=condD; IF r<>0 THEN RAISE EXCEPTION 'FALHA: designacao cancelada continua valendo'; END IF; n:=n+1;
  RESET ROLE;

  -- designacao encerrada: o condutor some da lista, mas o nome continua nas viagens antigas
  RESET ROLE;
  INSERT INTO public.designacoes_condutor(condutor_id, secretaria_origem_id, secretaria_destino_id, data_inicio, data_fim)
    VALUES (condD, sD, sB, current_date - 5, current_date - 4);
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,condutor_ida,status,secretaria_id)
    VALUES ('old@teste3.invalid', current_date - 5, '09:00', 'condd@teste3.invalid', 'Concluida', sB);
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.profiles WHERE id=condD; IF r<>0 THEN RAISE EXCEPTION 'FALHA: designacao encerrada ainda lista o condutor'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.nomes_condutores_escalados() x WHERE x->>'email'='condd@teste3.invalid'; IF r<>1 THEN RAISE EXCEPTION 'FALHA: viagem antiga perdeu o nome do condutor designado'; END IF; n:=n+1;
  BEGIN PERFORM public.listar_secretarias_destino(); RAISE EXCEPTION 'FALHA: admin comum listou destinos';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;

  -- ---------- gestora de frota so pelo superadmin ----------
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste3.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_secretaria(sB, '{"gestora_frota":true}'::jsonb, NULL, NULL); RAISE EXCEPTION 'FALHA: admin comum virou gestora de frota';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  UPDATE public.secretarias SET gestora_frota=true WHERE id=sB; GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin comum alterou secretarias direto'; END IF; n:=n+1;
  RESET ROLE;

  -- ---------- visitante sem login ----------
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.email', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  SELECT count(*) INTO r FROM public.veiculos;               IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante ve veiculos'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.designacoes_condutor;   IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante ve designacoes'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativa_secretarias; IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante ve espelhos'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativas;           IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante ve cooperativas'; END IF; n:=n+1;
  BEGIN PERFORM public.designar_condutor(condD, sB, amanha, amanha); RAISE EXCEPTION 'FALHA: visitante designou condutor';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; n:=n+1;
  RESET ROLE;

  RAISE EXCEPTION 'OK_TESTE';
 EXCEPTION WHEN OTHERS THEN
  msg := SQLERRM;
 END;
 IF msg = 'OK_TESTE' THEN
   INSERT INTO _resultado_teste VALUES ('ETAPA 3 OK (' || n || ' verificacoes). Nada foi gravado.');
 ELSE
   INSERT INTO _resultado_teste VALUES (msg);
 END IF;
END $$;

SELECT resultado FROM _resultado_teste;
