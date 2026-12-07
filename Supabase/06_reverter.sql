-- MARKCARRO - 06 REVERTER: remove as 2 funcoes da etapa 06 (nenhum dado e tocado).
DROP FUNCTION IF EXISTS public.comparar_secretarias(date, date);
DROP FUNCTION IF EXISTS public.tenho_comparacao_secretarias();
SELECT 'REVERTIDO' AS resultado;
