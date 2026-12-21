-- Desfaz a Etapa 15 (km por viagem, correcoes e avaliacoes). ATENCAO: apaga os dados dessas 3 tabelas.
BEGIN;
DROP FUNCTION IF EXISTS public.inicio_km_avaliacoes(), public.km_viagens_do_dia(date), public.estado_viagens(text[]), public.iniciar_viagem_km(text, text, integer),
  public.concluir_viagem_km(text, text, integer), public.admin_lancar_km_viagem(text, text, integer, integer, text), public.km_viagens_pendentes(),
  public.pedir_correcao_km(text, text, date, integer, integer, integer, integer, text), public.minhas_correcoes_km(), public.listar_correcoes_km(text),
  public.contar_correcoes_km_pendentes(), public.decidir_correcao_km(bigint, boolean, text), public.avaliar_viagem(text, text, integer, text[], text),
  public.avaliacoes_pendentes(), public.minhas_avaliacoes(), public.avaliacoes_do_setor(), public.sou_responsavel_de_setor(),
  public.relatorio_avaliacoes(date, date), public.relatorio_avaliacoes_situacao(date, date), public.relatorio_km_viagens(date, date),
  public.mc15_inicio(), public.mc15_eh_admin(integer), public.mc15_resp_setor(text, text, integer), public.mc15_nome(text), public.mc15_notificar(text, text, text), public.mc15_hoje();
DROP TABLE IF EXISTS public.km_correcoes, public.avaliacoes, public.km_viagens, public.mc15_config;
DROP FUNCTION IF EXISTS public.mc15_avaliacao_imutavel();
COMMIT;
