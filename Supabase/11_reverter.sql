-- ETAPA 17 - reverter (os enderecos ja copiados para os Locais permanecem; apague-os pela tela se quiser)
DROP TRIGGER IF EXISTS mc17_unidade_propaga_endereco ON public.unidades;
DROP TRIGGER IF EXISTS mc17_local_herda_endereco ON public.locais;
DROP FUNCTION IF EXISTS public.unidade_propaga_endereco();
DROP FUNCTION IF EXISTS public.local_herda_endereco_unidade();
CREATE OR REPLACE FUNCTION public.texto_para_mapa(p_texto text, p_sec integer) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
  SELECT CASE
    WHEN NULLIF(trim(p_texto), '') IS NULL THEN NULL
    WHEN EXISTS (SELECT 1 FROM public.locais l WHERE l.secretaria_id = p_sec AND lower(trim(l.nome)) = lower(trim(p_texto)))
      THEN (SELECT NULLIF(trim(l.endereco), '') FROM public.locais l
            WHERE l.secretaria_id = p_sec AND lower(trim(l.nome)) = lower(trim(p_texto)) LIMIT 1)
    ELSE trim(p_texto)
  END
$f$;
DROP FUNCTION IF EXISTS public._nome_chave(text);
