-- Reverter o 20
DROP TRIGGER IF EXISTS zzz_mc20_endereco_editar ON public.solicitacoes;
DROP FUNCTION IF EXISTS public.mc20_endereco_editar();
