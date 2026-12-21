DROP TRIGGER IF EXISTS zzz_mc16_endereco_outro ON public.solicitacoes;
DROP FUNCTION IF EXISTS public.mc16_endereco_outro();
-- as colunas ficam (guardam o que foi digitado); para apagar:
-- ALTER TABLE public.solicitacoes DROP COLUMN IF EXISTS origem_endereco_outro, DROP COLUMN IF EXISTS destino_endereco_outro;
