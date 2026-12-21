-- 16: endereco opcional quando a origem/destino e "Outro" local
-- O solicitante digita o endereco (opcional); ele vira o "Ver mapa" e a linha de endereco do card.
-- Pode rodar mais de uma vez. Volta: 16_reverter.sql
ALTER TABLE public.solicitacoes ADD COLUMN IF NOT EXISTS origem_endereco_outro text;
ALTER TABLE public.solicitacoes ADD COLUMN IF NOT EXISTS destino_endereco_outro text;

CREATE OR REPLACE FUNCTION public.mc16_endereco_outro() RETURNS trigger LANGUAGE plpgsql AS
$f$
BEGIN
  IF NULLIF(btrim(COALESCE(NEW.origem_endereco_outro, '')), '') IS NOT NULL THEN
    NEW.origem_mapa := left(btrim(NEW.origem_endereco_outro), 200);
  END IF;
  IF NULLIF(btrim(COALESCE(NEW.destino_endereco_outro, '')), '') IS NOT NULL THEN
    NEW.destino_mapa := left(btrim(NEW.destino_endereco_outro), 200);
  END IF;
  RETURN NEW;
END;
$f$;

-- nome com "zzz" para disparar depois dos outros gatilhos BEFORE INSERT (que preenchem origem_mapa pelo cadastro)
DROP TRIGGER IF EXISTS zzz_mc16_endereco_outro ON public.solicitacoes;
CREATE TRIGGER zzz_mc16_endereco_outro BEFORE INSERT ON public.solicitacoes
  FOR EACH ROW EXECUTE FUNCTION public.mc16_endereco_outro();
