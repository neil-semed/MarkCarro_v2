-- Reverte o 18. ATENCAO: apaga os pedidos do titular e a configuracao de privacidade. Rode 19_reverter.sql antes.
-- A agenda publica volta para a versao do 17 (sem telefone do setor).
BEGIN;
DROP FUNCTION IF EXISTS public.admin_privacidade_salvar(jsonb);
DROP FUNCTION IF EXISTS public.registrar_ciencia_privacidade(integer);
DROP FUNCTION IF EXISTS public.meus_dados();
DROP FUNCTION IF EXISTS public.exportar_meus_dados();
DROP FUNCTION IF EXISTS public.pedir_titular(text, text);
DROP FUNCTION IF EXISTS public.excluir_minha_conta(text);
DROP FUNCTION IF EXISTS public.listar_pedidos_titular(text);
DROP FUNCTION IF EXISTS public.contar_pedidos_titular_abertos();
DROP FUNCTION IF EXISTS public.decidir_pedido_titular(bigint, boolean, text);
DROP FUNCTION IF EXISTS public.setores_telefones();
DROP FUNCTION IF EXISTS public.mc18_avisar_admins(integer, text);
DROP FUNCTION IF EXISTS public.mc18_travas(boolean);
DROP FUNCTION IF EXISTS public.privacidade_info();
DROP TABLE IF EXISTS public.pedidos_titular;
DROP TABLE IF EXISTS public.mc18_config;
-- colunas (privacidade_*, anonimizado_em, telefone do setor) ficam: nao atrapalham.
COMMIT;
-- Depois rode 17_agenda_publica_minima.sql para voltar a agenda publica da versao anterior.
