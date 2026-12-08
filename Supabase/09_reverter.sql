-- Desfaz a Etapa 13 (nao apaga dados de condutores, veiculos nem secretarias).
DROP FUNCTION IF EXISTS public.salvar_condutor_frota(uuid, jsonb);
DROP FUNCTION IF EXISTS public.listar_condutores_frota();
DROP FUNCTION IF EXISTS public.definir_frota_edita_outras(integer, boolean);
DROP FUNCTION IF EXISTS public.pode_editar_condutor_frota(integer);
ALTER TABLE public.secretarias DROP COLUMN IF EXISTS frota_edita_outras;
