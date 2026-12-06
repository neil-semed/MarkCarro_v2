-- ============================================================================
-- MARKCARRO - 02 TESTE DE ISOLAMENTO (rode DEPOIS do 02_secretarias.sql; cobre tambem a etapa 01)
-- Cria, so durante o teste, uma secretaria falsa e 3 usuarios falsos, simula o
-- login de varias pessoas e confere que uma secretaria nao ve nem altera dados
-- da outra. TUDO e desfeito ao final: nada fica gravado.
-- Resultado: uma unica linha "ISOLAMENTO OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);

DO $$
DECLARE
  n integer := 0; v integer; r bigint; msg text;
  sB integer;
  adminB uuid := '00000000-0000-0000-0000-00000b000001';
  solicB uuid := '00000000-0000-0000-0000-00000b000002';
  condB  uuid := '00000000-0000-0000-0000-00000b000003';
  neil uuid; neil_em text; admr uuid; admr_em text; sol uuid; sol_em text;
  semed_email text; semed_user uuid; semed_cond_email text; dmin date;
BEGIN
 BEGIN
  -- ---------- montagem (como administrador do banco) ----------
  SELECT id, email INTO neil, neil_em FROM public.profiles WHERE superadmin LIMIT 1;
  SELECT id, email INTO admr, admr_em FROM public.profiles WHERE tipo='admin' AND NOT superadmin AND secretaria_id=1 LIMIT 1;
  SELECT id, email INTO sol, sol_em FROM public.profiles WHERE tipo='solicitante' AND secretaria_id=1 LIMIT 1;
  SELECT s.email_solicitante INTO semed_email FROM public.solicitacoes s WHERE s.secretaria_id=1 LIMIT 1;
  SELECT p.id INTO semed_user FROM public.profiles p WHERE lower(p.email)=lower(semed_email) LIMIT 1;
  SELECT condutor_ida INTO semed_cond_email FROM public.solicitacoes WHERE condutor_ida IS NOT NULL AND secretaria_id=1 LIMIT 1;

  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE ISOLAMENTO','TST') RETURNING id INTO sB;
  ALTER TABLE public.profiles DISABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO auth.users(id,email) VALUES (adminB,'adminb@teste-isolamento.invalid'),(solicB,'solicb@teste-isolamento.invalid'),(condB,'condb@teste-isolamento.invalid');
  INSERT INTO public.profiles(id,tipo,nome,email,secretaria_id,ver_agenda_geral) VALUES
    (adminB,'admin','Admin B','adminb@teste-isolamento.invalid',sB,false)
    ON CONFLICT (id) DO UPDATE SET tipo='admin', secretaria_id=sB;
  UPDATE public.profiles SET tipo='solicitante', secretaria_id=sB, unidade='UB', setor='SB' WHERE id=solicB;
  UPDATE public.profiles SET tipo='condutor', secretaria_id=sB, ver_agenda_geral=true WHERE id=condB;
  ALTER TABLE public.profiles ENABLE TRIGGER trg_proteger_colunas_privilegiadas_profiles;
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,unidade,setor,secretaria_id)
    VALUES ('solicb@teste-isolamento.invalid', current_date, '08:00', 'UB', 'SB', sB);

  -- ---------- administrador da secretaria B ----------
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id <> sB;       IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga solicitacoes de outra secretaria (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id <> sB;           IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga perfis de outra secretaria (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.registros_km WHERE secretaria_id <> sB;       IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga KM de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.destinatarios_relatorio WHERE secretaria_id<>sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga destinatarios de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.lista_emails_agenda WHERE secretaria_id<>sB;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga lista de e-mails de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.perfis_acesso WHERE secretaria_id<>sB;        IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga perfis de acesso de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativas WHERE secretaria_id<>sB;         IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B enxerga cooperativas de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.notificacoes WHERE tipo='aviso_admin' AND secretaria_id<>sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B le avisos de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.secretarias;                                  IF r<>1 THEN RAISE EXCEPTION 'FALHA: admin B ve % secretarias (esperado 1)', r; END IF; n:=n+1;

  UPDATE public.solicitacoes SET status='Cancelada' WHERE secretaria_id=1;          GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B alterou solicitacoes da SEMED (%)', r; END IF; n:=n+1;
  DELETE FROM public.solicitacoes WHERE secretaria_id=1;                            GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B excluiu solicitacoes da SEMED'; END IF; n:=n+1;
  UPDATE public.unidades SET nome='HACK' WHERE secretaria_id=1;                     GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B alterou unidades da SEMED'; END IF; n:=n+1;
  UPDATE public.profiles SET nome='HACK' WHERE secretaria_id=1;                     GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B alterou perfis da SEMED'; END IF; n:=n+1;

  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida,secretaria_id) VALUES ('x@teste-isolamento.invalid', current_date,'09:00',1) RETURNING secretaria_id INTO v;
  IF v<>sB THEN RAISE EXCEPTION 'FALHA: solicitacao criada pelo admin B caiu na secretaria %', v; END IF; n:=n+1;
  INSERT INTO public.unidades(nome,secretaria_id) VALUES ('ZZ unidade teste',1) RETURNING secretaria_id INTO v;
  IF v<>sB THEN RAISE EXCEPTION 'FALHA: unidade criada pelo admin B caiu na secretaria %', v; END IF; n:=n+1;

  UPDATE public.profiles SET secretaria_id=1, superadmin=true WHERE id=adminB;
  SELECT secretaria_id INTO v FROM public.profiles WHERE id=adminB;                 IF v<>sB THEN RAISE EXCEPTION 'FALHA: admin B trocou a propria secretaria'; END IF; n:=n+1;
  IF (SELECT superadmin FROM public.profiles WHERE id=adminB) THEN RAISE EXCEPTION 'FALHA: admin B virou superadmin'; END IF; n:=n+1;

  BEGIN INSERT INTO public.config_sistema(chave,valor) VALUES ('teste','x'); RAISE EXCEPTION 'FALHA: admin B gravou config_sistema';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END; n:=n+1;
  BEGIN INSERT INTO public.secretarias(nome,sigla) VALUES ('X','XX'); RAISE EXCEPTION 'FALHA: admin B criou secretaria';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END; n:=n+1;

  BEGIN PERFORM public.admin_upsert_perfil(semed_user, '{"tipo":"solicitante","email":"x@y.z"}'::jsonb); RAISE EXCEPTION 'FALHA: admin B alterou perfil da SEMED via RPC';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.admin_confirmar_email(semed_user); RAISE EXCEPTION 'FALHA: admin B confirmou e-mail de usuario da SEMED';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  IF public.admin_buscar_id_por_email(semed_email) IS NOT NULL THEN RAISE EXCEPTION 'FALHA: admin B achou usuario da SEMED por e-mail'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.nomes_solicitantes_viagens() x WHERE lower(x->>'email')=lower(semed_email); IF r<>0 THEN RAISE EXCEPTION 'FALHA: nomes_solicitantes_viagens vaza SEMED'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.nomes_condutores_escalados() x WHERE lower(x->>'email')=lower(semed_cond_email); IF r<>0 THEN RAISE EXCEPTION 'FALHA: nomes_condutores_escalados vaza SEMED'; END IF; n:=n+1;

  -- ---------- solicitante da secretaria B ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', solicB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'solicb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',solicB,'email','solicb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id<>sB;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante B enxerga viagens de outra secretaria (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id<>sB;     IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante B enxerga perfis de outra secretaria (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes;                          IF r<1 THEN RAISE EXCEPTION 'FALHA: solicitante B nao enxerga as proprias viagens'; END IF; n:=n+1;
  INSERT INTO public.solicitacoes(email_solicitante,data_viagem,hora_saida) VALUES ('solicb@teste-isolamento.invalid', current_date,'10:00') RETURNING secretaria_id INTO v;
  IF v<>sB THEN RAISE EXCEPTION 'FALHA: viagem do solicitante B caiu na secretaria %', v; END IF; n:=n+1;

  -- ---------- condutor da secretaria B com agenda geral ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', condB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'condb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',condB,'email','condb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id<>sB;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: condutor B (agenda geral) enxerga outra secretaria (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id<>sB;     IF r<>0 THEN RAISE EXCEPTION 'FALHA: condutor B enxerga perfis de outra secretaria'; END IF; n:=n+1;

  -- ---------- solicitante e administrador restrito da SEMED ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', sol::text, true);
  PERFORM set_config('request.jwt.claim.email', sol_em, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',sol,'email',sol_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB;   IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante SEMED enxerga a secretaria B'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id=sB;      IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante SEMED enxerga perfis da B'; END IF; n:=n+1;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', admr::text, true);
  PERFORM set_config('request.jwt.claim.email', admr_em, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',admr,'email',admr_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin SEMED enxerga a secretaria B'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id=sB;     IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin SEMED enxerga perfis da B'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.secretarias;                          IF r<>1 THEN RAISE EXCEPTION 'FALHA: admin SEMED ve % secretarias (esperado 1)', r; END IF; n:=n+1;

  -- ---------- superadmin: trabalha em UMA secretaria por vez ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', neil::text, true);
  PERFORM set_config('request.jwt.claim.email', neil_em, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',neil,'email',neil_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: superadmin na SEMED enxerga dados da B'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=1;   IF r<1 THEN RAISE EXCEPTION 'FALHA: superadmin nao enxerga a SEMED'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.unidades WHERE secretaria_id<>1;      IF r<>0 THEN RAISE EXCEPTION 'FALHA: superadmin na SEMED enxerga unidades de outra'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.secretarias;                          IF r<2 THEN RAISE EXCEPTION 'FALHA: superadmin ve % secretarias', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.listar_secretarias_resumo();          IF r<2 THEN RAISE EXCEPTION 'FALHA: resumo de secretarias vazio'; END IF; n:=n+1;
  IF (public.minha_secretaria_info()->>'id')::int <> 1 OR NOT (public.minha_secretaria_info()->>'superadmin')::boolean THEN RAISE EXCEPTION 'FALHA: info da secretaria do superadmin'; END IF; n:=n+1;

  PERFORM public.trocar_secretaria_ativa(sB);
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=1 AND lower(email_solicitante)<>lower(neil_em) AND lower(COALESCE(condutor_ida,''))<>lower(neil_em) AND lower(COALESCE(condutor_volta,''))<>lower(neil_em);   IF r<>0 THEN RAISE EXCEPTION 'FALHA: superadmin na B enxerga SEMED'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB;  IF r<1 THEN RAISE EXCEPTION 'FALHA: superadmin na B nao enxerga a B'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.unidades WHERE secretaria_id=1;       IF r<>0 THEN RAISE EXCEPTION 'FALHA: superadmin na B enxerga unidades da SEMED'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles WHERE secretaria_id=1 AND id<>neil; IF r<>0 THEN RAISE EXCEPTION 'FALHA: superadmin na B enxerga perfis da SEMED'; END IF; n:=n+1;
  IF (public.minha_secretaria_info()->>'id')::int <> sB THEN RAISE EXCEPTION 'FALHA: info nao mudou para a B'; END IF; n:=n+1;
  INSERT INTO public.unidades(nome) VALUES ('ZZ unidade super') RETURNING secretaria_id INTO v;
  IF v<>sB THEN RAISE EXCEPTION 'FALHA: registro do superadmin na B caiu na secretaria %', v; END IF; n:=n+1;
  UPDATE public.solicitacoes SET status='Cancelada' WHERE secretaria_id=1 AND lower(email_solicitante)<>lower(neil_em);  GET DIAGNOSTICS r = ROW_COUNT; IF r<>0 THEN RAISE EXCEPTION 'FALHA: superadmin na B alterou SEMED'; END IF; n:=n+1;

  PERFORM public.trocar_secretaria_ativa(1);
  SELECT secretaria_ativa_id INTO v FROM public.profiles WHERE id=neil;     IF v IS NOT NULL THEN RAISE EXCEPTION 'FALHA: voltar para a propria secretaria nao limpou a ativa'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=1;   IF r<1 THEN RAISE EXCEPTION 'FALHA: superadmin nao voltou para a SEMED'; END IF; n:=n+1;

  -- criar secretaria copiando a estrutura da SEMED
  v := public.salvar_secretaria(NULL, '{"nome":"Secretaria Copia","sigla":"cpy","agenda_combinada":false,"tipos_veiculo":["Carro","Van"]}'::jsonb, ARRAY[1], 1);
  SELECT count(*) INTO r FROM public.unidades WHERE secretaria_id=1;
  IF r < 1 THEN RAISE EXCEPTION 'FALHA: SEMED sem unidades'; END IF;
  RESET ROLE;
  SELECT count(*) INTO r FROM public.unidades WHERE secretaria_id=v;
  IF r <> (SELECT count(*) FROM public.unidades WHERE secretaria_id=1) THEN RAISE EXCEPTION 'FALHA: copia de unidades incompleta (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.tabelas_apoio WHERE secretaria_id=v;
  IF r <> (SELECT count(*) FROM public.tabelas_apoio WHERE secretaria_id=1) THEN RAISE EXCEPTION 'FALHA: copia de setores incompleta'; END IF; n:=n+1;
  IF EXISTS (SELECT 1 FROM public.tabelas_apoio WHERE secretaria_id=v AND email IS NOT NULL) THEN RAISE EXCEPTION 'FALHA: copia levou e-mail de responsavel'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.locais WHERE secretaria_id=v;
  IF r <> (SELECT count(*) FROM public.locais WHERE secretaria_id=1) THEN RAISE EXCEPTION 'FALHA: copia de locais incompleta'; END IF; n:=n+1;
  IF (SELECT sigla FROM public.secretarias WHERE id=v) <> 'CPY' THEN RAISE EXCEPTION 'FALHA: sigla nao foi para maiusculas'; END IF; n:=n+1;
  IF (SELECT tipos_veiculo FROM public.secretarias WHERE id=v) <> ARRAY['Carro','Van'] THEN RAISE EXCEPTION 'FALHA: tipos de veiculo'; END IF; n:=n+1;
  IF NOT EXISTS (SELECT 1 FROM public.secretaria_relatorios WHERE secretaria_id=v AND ver_secretaria_id=1) THEN RAISE EXCEPTION 'FALHA: liberacao de relatorio nao gravada'; END IF; n:=n+1;
  -- mesmos nomes em secretarias diferentes: permitido; repetidos na mesma: bloqueado
  BEGIN INSERT INTO public.unidades(nome, secretaria_id) SELECT nome, v FROM public.unidades WHERE secretaria_id=1 LIMIT 1; RAISE EXCEPTION 'FALHA: nome repetido na mesma secretaria foi aceito';
  EXCEPTION WHEN unique_violation THEN NULL; END; n:=n+1;
  INSERT INTO public.unidades(nome, secretaria_id) VALUES ('ZZ mesmo nome', 1), ('ZZ mesmo nome', sB); n:=n+1;
  -- validacoes
  PERFORM set_config('request.jwt.claim.sub', neil::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',neil,'email',neil_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.salvar_secretaria(NULL, '{"nome":"Outra","sigla":"SEMED","tipos_veiculo":["Carro"]}'::jsonb); RAISE EXCEPTION 'FALHA: sigla repetida aceita';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.salvar_secretaria(NULL, '{"nome":"Outra","sigla":"OUT","tipos_veiculo":[]}'::jsonb); RAISE EXCEPTION 'FALHA: secretaria sem tipo de veiculo aceita';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.salvar_secretaria(1, '{"nome":"Secretaria Municipal de Educação","sigla":"SEMED","ativo":false,"tipos_veiculo":["Carro"]}'::jsonb); RAISE EXCEPTION 'FALHA: desativou a secretaria do superadmin';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;

  -- ---------- admin da B nao mexe em secretarias nem troca de secretaria ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN PERFORM public.listar_secretarias_resumo(); RAISE EXCEPTION 'FALHA: admin B listou secretarias'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.salvar_secretaria(NULL, '{"nome":"X","sigla":"XX","tipos_veiculo":["Carro"]}'::jsonb); RAISE EXCEPTION 'FALHA: admin B criou secretaria por funcao'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  BEGIN PERFORM public.trocar_secretaria_ativa(1); RAISE EXCEPTION 'FALHA: admin B trocou de secretaria'; EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  UPDATE public.profiles SET secretaria_ativa_id=1 WHERE id=adminB;
  SELECT secretaria_ativa_id INTO v FROM public.profiles WHERE id=adminB;   IF v IS NOT NULL THEN RAISE EXCEPTION 'FALHA: admin B gravou secretaria ativa'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.secretaria_relatorios;                 IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B ve liberacoes de outras (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.locais WHERE secretaria_id<>sB;        IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B ve locais de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.tabelas_apoio WHERE secretaria_id<>sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin B ve setores de outra secretaria'; END IF; n:=n+1;
  IF (public.minha_secretaria_info()->>'id')::int <> sB OR (public.minha_secretaria_info()->>'superadmin')::boolean THEN RAISE EXCEPTION 'FALHA: info do admin B'; END IF; n:=n+1;

  -- ---------- solicitante e condutor da B: so opcoes da B ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', solicB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'solicb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',solicB,'email','solicb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.unidades WHERE secretaria_id<>sB;     IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante B ve unidades de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.locais WHERE secretaria_id<>sB;       IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante B ve locais de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.tabelas_apoio WHERE secretaria_id<>sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante B ve setores de outra secretaria'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.cooperativas WHERE secretaria_id<>sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante B ve cooperativas de outra'; END IF; n:=n+1;

  -- ---------- secretaria DESATIVADA: sem acesso aos dados ----------
  RESET ROLE;
  UPDATE public.secretarias SET ativo=false WHERE id=sB;
  PERFORM set_config('request.jwt.claim.sub', adminB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'adminb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',adminB,'email','adminb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin de secretaria desativada ainda ve viagens (%)', r; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.unidades;      IF r<>0 THEN RAISE EXCEPTION 'FALHA: admin de secretaria desativada ainda ve unidades'; END IF; n:=n+1;
  IF (public.minha_secretaria_info()->>'ativo')::boolean THEN RAISE EXCEPTION 'FALHA: info nao mostra secretaria desativada'; END IF; n:=n+1;
  BEGIN INSERT INTO public.unidades(nome) VALUES ('ZZ nao deveria'); RAISE EXCEPTION 'FALHA: gravou em secretaria desativada';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'FALHA%' THEN RAISE; END IF; END; n:=n+1;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', solicB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'solicb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',solicB,'email','solicb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB AND lower(email_solicitante)<>'solicb@teste-isolamento.invalid'; IF r<>0 THEN RAISE EXCEPTION 'FALHA: solicitante de secretaria desativada ve viagens de outros'; END IF; n:=n+1;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', condB::text, true);
  PERFORM set_config('request.jwt.claim.email', 'condb@teste-isolamento.invalid', true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',condB,'email','condb@teste-isolamento.invalid','role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB; IF r<>0 THEN RAISE EXCEPTION 'FALHA: condutor de secretaria desativada ve viagens'; END IF; n:=n+1;
  -- o superadmin ainda entra na secretaria desativada (para reativar)
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', neil::text, true);
  PERFORM set_config('request.jwt.claim.email', neil_em, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub',neil,'email',neil_em,'role','authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.trocar_secretaria_ativa(sB);
  SELECT count(*) INTO r FROM public.solicitacoes WHERE secretaria_id=sB; IF r<1 THEN RAISE EXCEPTION 'FALHA: superadmin nao acessa secretaria desativada'; END IF; n:=n+1;
  PERFORM public.trocar_secretaria_ativa(1);
  RESET ROLE;
  UPDATE public.secretarias SET ativo=true WHERE id=sB;

  -- ---------- agenda combinada: so quem tem a opcao ligada ----------
  SELECT min(s.data_viagem) INTO dmin FROM public.solicitacoes s WHERE s.secretaria_id=1 AND s.status='Confirmada' AND (s.condutor_ida IS NOT NULL OR s.condutor_volta IS NOT NULL);
  IF dmin IS NOT NULL THEN
    SELECT count(*) INTO r FROM public.agenda_publica_veiculos(dmin, dmin + 90);
    IF r > 0 THEN
      UPDATE public.secretarias SET agenda_combinada=false WHERE id=1;
      SELECT count(*) INTO v FROM public.agenda_publica_veiculos(dmin, dmin + 90);
      IF v <> 0 THEN RAISE EXCEPTION 'FALHA: agenda publica mostra secretaria sem agenda combinada'; END IF; n:=n+1;
      UPDATE public.secretarias SET agenda_combinada=true WHERE id=1;
      SELECT count(*) INTO v FROM public.agenda_publica_veiculos(dmin, dmin + 90);
      IF v <> r THEN RAISE EXCEPTION 'FALHA: agenda publica mudou ao religar'; END IF; n:=n+1;
    END IF;
  END IF;

  -- ---------- visitante sem login ----------
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.email', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
  SET LOCAL ROLE anon;
  SELECT count(*) INTO r FROM public.solicitacoes;  IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante sem login ve solicitacoes'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.locais;        IF r<1 THEN RAISE EXCEPTION 'FALHA: visitante nao le locais (tela Criar conta)'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.tabelas_apoio; IF r<1 THEN RAISE EXCEPTION 'FALHA: visitante nao le setores (tela Criar conta)'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.unidades;      IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante ve unidades'; END IF; n:=n+1;
  SELECT count(*) INTO r FROM public.profiles;      IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante sem login ve perfis'; END IF; n:=n+1;
  BEGIN                                       -- sem permissao de execucao tambem e resultado correto
    SELECT count(*) INTO r FROM public.nomes_condutores_escalados(); IF r<>0 THEN RAISE EXCEPTION 'FALHA: visitante sem login ve condutores'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END; n:=n+1;

  RESET ROLE;
  RAISE EXCEPTION 'OK_TESTE';          -- forca o desfazer de tudo que foi criado acima
 EXCEPTION WHEN OTHERS THEN
  msg := SQLERRM;
 END;
 IF msg = 'OK_TESTE' THEN
   INSERT INTO _resultado_teste VALUES ('ISOLAMENTO OK (' || n || ' verificacoes). Nada foi gravado.');
 ELSE
   INSERT INTO _resultado_teste VALUES (msg);
 END IF;
END $$;

SELECT resultado FROM _resultado_teste;
