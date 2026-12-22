-- 20: o endereco de "Outro" local tambem vale quando a solicitacao e editada
-- Antes so valia na criacao. Agora, ao mudar origem, destino ou endereco, o "Ver mapa" acompanha.
-- Pode rodar mais de uma vez. Volta: 20_reverter.sql
CREATE OR REPLACE FUNCTION public.mc20_endereco_editar() RETURNS trigger LANGUAGE plpgsql AS
$f$
DECLARE v text;
BEGIN
  IF NEW.origem IS DISTINCT FROM OLD.origem
     OR NEW.origem_endereco_outro IS DISTINCT FROM OLD.origem_endereco_outro THEN
    IF NULLIF(btrim(COALESCE(NEW.origem_endereco_outro, '')), '') IS NOT NULL THEN
      NEW.origem_mapa := left(btrim(NEW.origem_endereco_outro), 200);
    ELSIF to_regprocedure('public.mc14_endereco_por_nome(text,integer)') IS NOT NULL THEN
      EXECUTE 'SELECT public.mc14_endereco_por_nome($1, $2)' INTO v USING NEW.origem, NEW.secretaria_id;
      NEW.origem_mapa := v;
    ELSE
      NEW.origem_mapa := NULL;
    END IF;
  END IF;
  IF NEW.destino IS DISTINCT FROM OLD.destino
     OR NEW.destino_endereco_outro IS DISTINCT FROM OLD.destino_endereco_outro THEN
    IF NULLIF(btrim(COALESCE(NEW.destino_endereco_outro, '')), '') IS NOT NULL THEN
      NEW.destino_mapa := left(btrim(NEW.destino_endereco_outro), 200);
    ELSIF to_regprocedure('public.mc14_endereco_por_nome(text,integer)') IS NOT NULL THEN
      EXECUTE 'SELECT public.mc14_endereco_por_nome($1, $2)' INTO v USING NEW.destino, NEW.secretaria_id;
      NEW.destino_mapa := v;
    ELSE
      NEW.destino_mapa := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$f$;

DROP TRIGGER IF EXISTS zzz_mc20_endereco_editar ON public.solicitacoes;
CREATE TRIGGER zzz_mc20_endereco_editar BEFORE UPDATE OF origem, destino, origem_endereco_outro, destino_endereco_outro
  ON public.solicitacoes FOR EACH ROW EXECUTE FUNCTION public.mc20_endereco_editar();
