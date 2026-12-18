-- ============================================================================
-- MARKCARRO - 00 DIAGNÓSTICO DE SEGURANÇA DO BANCO (SOMENTE LEITURA - não altera nada)
-- Rode no SQL Editor do Supabase e confira cada bloco. "Esperado" diz o que deve aparecer.
-- ============================================================================

-- A) Tabelas do schema public SEM RLS ligado.  Esperado: nenhuma linha.
SELECT c.relname AS tabela_sem_rls
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity
ORDER BY 1;

-- B) O que um visitante SEM LOGIN (anon) pode fazer nas tabelas.
--    Esperado: só leitura (SELECT) e só em locais / tabelas_apoio (e o que você liberou de propósito).
SELECT c.relname AS tabela,
       string_agg(DISTINCT g.privilege_type, ', ' ORDER BY g.privilege_type) AS privilegios_anon
FROM information_schema.role_table_grants g
JOIN pg_class c ON c.relname = g.table_name
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = g.table_schema
WHERE g.table_schema = 'public' AND g.grantee = 'anon' AND c.relrowsecurity
GROUP BY c.relname ORDER BY 1;

-- C) Políticas (RLS) que valem para anon/PUBLIC. Esperado: apenas leitura de locais / tabelas_apoio.
SELECT p.tablename, p.policyname, p.cmd, p.roles, p.qual
FROM pg_policies p
WHERE p.schemaname = 'public' AND (p.roles::text LIKE '%anon%' OR p.roles::text LIKE '%public%')
ORDER BY 1, 2;

-- D) Funções do banco que anon consegue executar. Esperado (depois do 13b): só 4
--    (listar_secretarias_publicas, ajuda_guias_publicas, agenda_publica_veiculos, completar_cadastro_proprio).
SELECT p.oid::regprocedure AS funcao, p.prosecdef AS security_definer
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prorettype <> 'trigger'::regtype
  AND has_function_privilege('anon', p.oid, 'EXECUTE')
ORDER BY 1::text;

-- E) Funções SECURITY DEFINER sem search_path fixo (risco de sequestro de função). Esperado: nenhuma.
SELECT p.oid::regprocedure AS funcao
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef
  AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(p.proconfig, '{}')) cfg WHERE cfg LIKE 'search_path=%')
ORDER BY 1::text;

-- F) Views que ignoram a RLS (rodam com o poder do dono). Esperado: nenhuma (ou só as que você conhece).
SELECT c.relname AS view_sem_security_invoker
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'v'
  AND NOT COALESCE((SELECT true FROM unnest(COALESCE(c.reloptions, '{}')) o WHERE o = 'security_invoker=true'), false);

-- G) Quem é admin / superadmin hoje (confira se só tem gente que deveria ter).
SELECT email, nome, tipo, superadmin, ativo FROM public.profiles WHERE tipo = 'admin' OR superadmin ORDER BY superadmin DESC, email;

-- H) Contas ainda "pendentes" há mais de 7 dias (cadastros esquecidos).
SELECT email, nome, created_at FROM public.profiles WHERE situacao_conta = 'pendente' AND created_at < now() - interval '7 days' ORDER BY created_at;

-- I) Proteções desta blindagem instaladas? Esperado: 1 linha por item (se já rodou o 13).
SELECT tgname AS protecao, tgrelid::regclass AS tabela FROM pg_trigger WHERE tgname LIKE 'mc13\_%' ESCAPE '\' AND NOT tgisinternal ORDER BY 1, 2;
