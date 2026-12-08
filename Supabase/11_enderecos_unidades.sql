-- ============================================================================
-- MARKCARRO - ETAPA 17: endereco das Unidades vale tambem para os Locais (origem/destino)
-- Rode DEPOIS do 10. Seguro rodar mais de uma vez.
--
-- Se uma Unidade e tambem um Local (mesmo nome, na mesma secretaria), o Local passa a usar o
-- endereco da Unidade quando o proprio Local esta sem endereco. Sem novo lancamento de dados:
--   1) preenche agora os Locais sem endereco a partir das Unidades de mesmo nome;
--   2) Local novo ou editado sem endereco recebe o da Unidade;
--   3) se o endereco da Unidade mudar, o Local que usava o endereco antigo acompanha;
--   4) o botao "Ver mapa" das viagens NOVAS tambem usa o endereco da Unidade (quando o Local nao tem).
-- Endereco digitado no proprio Local nunca e sobrescrito. Viagens ja criadas nao mudam.
-- ============================================================================
CREATE OR REPLACE FUNCTION public._nome_chave(t text) RETURNS text LANGUAGE sql IMMUTABLE AS
$f$ SELECT lower(regexp_replace(trim(COALESCE(t, '')), '\s+', ' ', 'g')) $f$;

-- 1. Preenche agora ---------------------------------------------------------------------------------------------
UPDATE public.locais l SET endereco = trim(u.endereco)
FROM public.unidades u
WHERE u.secretaria_id = l.secretaria_id AND public._nome_chave(u.nome) = public._nome_chave(l.nome)
  AND NULLIF(trim(COALESCE(l.endereco, '')), '') IS NULL AND NULLIF(trim(COALESCE(u.endereco, '')), '') IS NOT NULL;

-- 2. Local novo/editado sem endereco herda o da Unidade ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.local_herda_endereco_unidade() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NULLIF(trim(COALESCE(NEW.endereco, '')), '') IS NULL THEN
    NEW.endereco := (SELECT NULLIF(trim(u.endereco), '') FROM public.unidades u
                     WHERE u.secretaria_id = NEW.secretaria_id AND public._nome_chave(u.nome) = public._nome_chave(NEW.nome)
                       AND NULLIF(trim(COALESCE(u.endereco, '')), '') IS NOT NULL LIMIT 1);
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS mc17_local_herda_endereco ON public.locais;
CREATE TRIGGER mc17_local_herda_endereco BEFORE INSERT OR UPDATE OF nome, endereco ON public.locais
  FOR EACH ROW EXECUTE FUNCTION public.local_herda_endereco_unidade();

-- 3. Unidade nova ou com endereco alterado: o Local de mesmo nome acompanha (se estava vazio ou igual ao antigo) --
CREATE OR REPLACE FUNCTION public.unidade_propaga_endereco() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NULLIF(trim(COALESCE(NEW.endereco, '')), '') IS NOT NULL THEN
    UPDATE public.locais l SET endereco = trim(NEW.endereco)
    WHERE l.secretaria_id = NEW.secretaria_id AND public._nome_chave(l.nome) = public._nome_chave(NEW.nome)
      AND (NULLIF(trim(COALESCE(l.endereco, '')), '') IS NULL
           OR (TG_OP = 'UPDATE' AND public._nome_chave(l.endereco) = public._nome_chave(OLD.endereco)));
  END IF;
  RETURN NEW;
END;
$f$;
DROP TRIGGER IF EXISTS mc17_unidade_propaga_endereco ON public.unidades;
CREATE TRIGGER mc17_unidade_propaga_endereco AFTER INSERT OR UPDATE OF endereco, nome ON public.unidades
  FOR EACH ROW EXECUTE FUNCTION public.unidade_propaga_endereco();

-- 4. "Ver mapa" das viagens novas: Local com endereco; senao Unidade de mesmo nome; senao o texto digitado ---------
CREATE OR REPLACE FUNCTION public.texto_para_mapa(p_texto text, p_sec integer) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT CASE
    WHEN NULLIF(trim(p_texto), '') IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM public.locais l WHERE l.secretaria_id = p_sec AND public._nome_chave(l.nome) = public._nome_chave(p_texto))
      THEN COALESCE(
             (SELECT NULLIF(trim(l.endereco), '') FROM public.locais l
               WHERE l.secretaria_id = p_sec AND public._nome_chave(l.nome) = public._nome_chave(p_texto) LIMIT 1),
             (SELECT NULLIF(trim(u.endereco), '') FROM public.unidades u
               WHERE u.secretaria_id = p_sec AND public._nome_chave(u.nome) = public._nome_chave(p_texto) LIMIT 1))
    ELSE COALESCE(
             (SELECT NULLIF(trim(u.endereco), '') FROM public.unidades u
               WHERE u.secretaria_id = p_sec AND public._nome_chave(u.nome) = public._nome_chave(p_texto) LIMIT 1),
             trim(p_texto))
  END
$f$;
