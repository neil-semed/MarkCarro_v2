-- MARKCARRO - 07 REVERTER: remove a tabela de guias editados e a funcao (os guias padrao ficam no app).
DROP FUNCTION IF EXISTS public.ajuda_guias_publicas();
DROP TABLE IF EXISTS public.ajuda_guias;
DROP FUNCTION IF EXISTS public.mc7_ajuda_carimbo();
SELECT 'REVERTIDO' AS resultado;
