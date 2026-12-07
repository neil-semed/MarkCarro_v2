-- ============================================================================
-- MARKCARRO - ETAPA 8: nome do condutor no cartao do veiculo (so aparencia)
-- Acrescenta "condutor_nomes" na lista de veiculos da gestora de frota. Nada mais muda.
-- Seguro rodar mais de uma vez.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.listar_frota_gestao() RETURNS SETOF jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS
$f$
BEGIN
  IF NOT public.pode_gerir_frota() THEN RAISE EXCEPTION 'Sem permissão.'; END IF;
  RETURN QUERY
  SELECT jsonb_build_object('id', v.id, 'placa', v.placa, 'modelo', v.modelo, 'tipo', v.tipo, 'capacidade', v.capacidade,
    'cooperativa_id', v.cooperativa_id, 'cooperativa_nome', c.nome, 'secretaria_id', v.secretaria_id, 'secretaria_sigla', s.sigla,
    'ativo', v.ativo, 'condutores', (SELECT count(*) FROM public.profiles p WHERE p.veiculo_id = v.id),
    'condutor_nomes', COALESCE((SELECT jsonb_agg(p.nome ORDER BY p.nome) FROM public.profiles p WHERE p.veiculo_id = v.id AND p.tipo = 'condutor' AND p.ativo), '[]'::jsonb))
  FROM public.veiculos v
  LEFT JOIN public.cooperativas c ON c.id = v.cooperativa_id
  LEFT JOIN public.secretarias s ON s.id = v.secretaria_id
  WHERE public.is_superadmin() OR v.gestora_id = public.minha_secretaria()
  ORDER BY v.placa;
END;
$f$;
REVOKE ALL ON FUNCTION public.listar_frota_gestao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_frota_gestao() TO authenticated;
