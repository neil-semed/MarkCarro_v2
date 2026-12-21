-- Desfaz a Etapa 14: apaga apenas os enderecos que o script 14 preencheu (os ids ficam em mc14_backfill_enderecos).
BEGIN;
ALTER TABLE public.solicitacoes DISABLE TRIGGER USER;
UPDATE public.solicitacoes s SET origem_mapa = NULL
  WHERE s.id::text IN (SELECT solicitacao_id FROM public.mc14_backfill_enderecos WHERE campo = 'origem_mapa');
UPDATE public.solicitacoes s SET destino_mapa = NULL
  WHERE s.id::text IN (SELECT solicitacao_id FROM public.mc14_backfill_enderecos WHERE campo = 'destino_mapa');
ALTER TABLE public.solicitacoes ENABLE TRIGGER USER;
DROP TABLE public.mc14_backfill_enderecos;
COMMIT;
