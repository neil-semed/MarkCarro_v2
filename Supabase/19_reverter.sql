-- Reverte o 19: tira a rotina de guarda. Nao desfaz anonimizacoes ja feitas (nao ha como voltar).
BEGIN;
DROP FUNCTION IF EXISTS public.guarda_dados_previa();
DROP FUNCTION IF EXISTS public.guarda_dados_anonimizar();
DROP FUNCTION IF EXISTS public.mc19_guarda(boolean);
DROP FUNCTION IF EXISTS public.mc19_trocar_email(text, text);
DROP FUNCTION IF EXISTS public.mc19_cfg(text, int);
DROP FUNCTION IF EXISTS public.mc19_pseudo(text);
DROP TABLE IF EXISTS public.mc19_guarda_log;
CREATE OR REPLACE FUNCTION public.mc15_avaliacao_imutavel() RETURNS trigger LANGUAGE plpgsql AS
$f$ BEGIN RAISE EXCEPTION 'Avaliação salva não pode ser editada nem apagada.'; END; $f$;
-- a linha "sal" de mc18_config fica (necessaria para ler pseudonimos ja gravados)
COMMIT;
