-- ============================================================================
-- MARKCARRO - 11 TESTE (rode DEPOIS do 11_enderecos_unidades.sql). Tudo e desfeito ao final.
-- Resultado: "ETAPA 17 OK (nn verificacoes)" ou "FALHA: ...".
-- ============================================================================
CREATE TEMP TABLE _resultado_teste (resultado text);
DO $$
DECLARE n integer := 0; msg text; sA integer; sB integer; t text; l1 integer; l2 integer; l3 integer;
BEGIN
 BEGIN
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE A11','TA11') RETURNING id INTO sA;
  INSERT INTO public.secretarias(nome, sigla) VALUES ('TESTE B11','TB11') RETURNING id INTO sB;
  INSERT INTO public.unidades(nome, endereco, secretaria_id) VALUES ('EM Teste Um', 'R. Um, 10 - Centro', sA), ('EM Teste Dois', NULL, sA), ('EM Teste Tres', 'R. Tres, 30', sB);
  INSERT INTO public.locais(nome, secretaria_id, endereco) VALUES ('em  teste um', sA, NULL) RETURNING id INTO l1;     -- mesmo nome (caixa/espacos), sem endereco
  INSERT INTO public.locais(nome, secretaria_id, endereco) VALUES ('EM Teste Dois', sA, NULL) RETURNING id INTO l2;    -- unidade sem endereco
  INSERT INTO public.locais(nome, secretaria_id, endereco) VALUES ('EM Teste Tres', sA, NULL) RETURNING id INTO l3;    -- unidade de OUTRA secretaria
  -- (2) local novo sem endereco herda da unidade da mesma secretaria
  IF (SELECT endereco FROM public.locais WHERE id=l1) <> 'R. Um, 10 - Centro' THEN RAISE EXCEPTION 'FALHA: local novo nao herdou o endereco da unidade'; END IF; n:=n+1;
  IF (SELECT endereco FROM public.locais WHERE id=l2) IS NOT NULL THEN RAISE EXCEPTION 'FALHA: herdou endereco de unidade sem endereco'; END IF; n:=n+1;
  IF (SELECT endereco FROM public.locais WHERE id=l3) IS NOT NULL THEN RAISE EXCEPTION 'FALHA: herdou endereco de unidade de outra secretaria'; END IF; n:=n+1;
  -- endereco digitado no local nao e sobrescrito
  UPDATE public.locais SET endereco = 'Endereco proprio, 99' WHERE id = l1;
  IF (SELECT endereco FROM public.locais WHERE id=l1) <> 'Endereco proprio, 99' THEN RAISE EXCEPTION 'FALHA: endereco proprio foi sobrescrito'; END IF; n:=n+1;
  UPDATE public.unidades SET endereco = 'R. Um, 11 - Centro' WHERE nome = 'EM Teste Um' AND secretaria_id = sA;
  IF (SELECT endereco FROM public.locais WHERE id=l1) <> 'Endereco proprio, 99' THEN RAISE EXCEPTION 'FALHA: mudanca na unidade sobrescreveu endereco proprio do local'; END IF; n:=n+1;
  -- (3) unidade ganha endereco: local vazio acompanha
  UPDATE public.unidades SET endereco = 'R. Dois, 20' WHERE nome = 'EM Teste Dois' AND secretaria_id = sA;
  IF (SELECT endereco FROM public.locais WHERE id=l2) <> 'R. Dois, 20' THEN RAISE EXCEPTION 'FALHA: local vazio nao acompanhou a unidade'; END IF; n:=n+1;
  -- unidade muda de novo: local que usava o endereco antigo acompanha
  UPDATE public.unidades SET endereco = 'R. Dois, 21' WHERE nome = 'EM Teste Dois' AND secretaria_id = sA;
  IF (SELECT endereco FROM public.locais WHERE id=l2) <> 'R. Dois, 21' THEN RAISE EXCEPTION 'FALHA: local nao acompanhou a mudanca do endereco da unidade'; END IF; n:=n+1;
  -- (1) preenchimento em massa (como o UPDATE do script)
  UPDATE public.locais SET endereco = NULL WHERE id = l2;
  UPDATE public.locais l SET endereco = trim(u.endereco) FROM public.unidades u
   WHERE u.secretaria_id = l.secretaria_id AND public._nome_chave(u.nome) = public._nome_chave(l.nome)
     AND NULLIF(trim(COALESCE(l.endereco, '')), '') IS NULL AND NULLIF(trim(COALESCE(u.endereco, '')), '') IS NOT NULL AND l.secretaria_id = sA;
  IF (SELECT endereco FROM public.locais WHERE id=l2) <> 'R. Dois, 21' THEN RAISE EXCEPTION 'FALHA: preenchimento em massa nao funcionou'; END IF; n:=n+1;
  -- (4) Ver mapa
  SELECT public.texto_para_mapa('EM Teste Um', sA) INTO t;
  IF t <> 'Endereco proprio, 99' THEN RAISE EXCEPTION 'FALHA: mapa nao usou o endereco do local (%)', t; END IF; n:=n+1;
  UPDATE public.locais SET endereco = NULL WHERE id = l2;
  SELECT public.texto_para_mapa('EM Teste Dois', sA) INTO t;   -- local sem endereco (trigger so age em INSERT/UPDATE de nome/endereco: refaz) 
  IF t IS DISTINCT FROM 'R. Dois, 21' THEN RAISE EXCEPTION 'FALHA: mapa nao caiu para o endereco da unidade (%)', t; END IF; n:=n+1;
  SELECT public.texto_para_mapa('Texto livre qualquer', sA) INTO t;
  IF t <> 'Texto livre qualquer' THEN RAISE EXCEPTION 'FALHA: Outro local deixou de buscar o texto digitado'; END IF; n:=n+1;
  SELECT public.texto_para_mapa('EM Teste Tres', sB) INTO t;
  IF t <> 'R. Tres, 30' THEN RAISE EXCEPTION 'FALHA: mapa da unidade que nao esta em Locais'; END IF; n:=n+1;
  SELECT public.texto_para_mapa('EM Teste Um', sB) INTO t;
  IF t <> 'EM Teste Um' THEN RAISE EXCEPTION 'FALHA: mapa vazou endereco de outra secretaria (%)', t; END IF; n:=n+1;
  RAISE EXCEPTION 'OK_ROLLBACK %', n;
 EXCEPTION WHEN OTHERS THEN
  msg := SQLERRM;
  IF msg LIKE 'OK_ROLLBACK %' THEN INSERT INTO _resultado_teste VALUES ('ETAPA 17 OK (' || substr(msg, 13) || ' verificacoes). Nada foi gravado.');
  ELSE INSERT INTO _resultado_teste VALUES (CASE WHEN msg LIKE 'FALHA%' THEN msg ELSE 'FALHA: ' || msg END); END IF;
 END;
END $$;
SELECT resultado FROM _resultado_teste;
