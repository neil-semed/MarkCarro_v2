// ============================================================
// MARKCARRO - Página: Viagens do Dia (Solicitante)
// ============================================================
// Pedido do usuário: "criar uma tela para apresentar todas as viagens do
// dia - cards empilhados mostrando o horário de saída e retorno, origem
// e destino, solicitante e motorista escalado - usar cores direfentes".
// Confirmado via pergunta ao usuário: escopo = TODA A ORGANIZAÇÃO (não
// só o próprio setor), cores = por STATUS da viagem (mesmo padrão já
// usado nos outros ".trip-card" do app), local = nova aba na barra
// inferior do Solicitante.
//
// IMPORTANTE: como isso é "toda a organização" (não só as próprias
// solicitações nem só o próprio setor), depende de uma policy de RLS
// nova - ver supabase_rls_viagens_do_dia_solicitante.sql. Sem rodar
// aquele SQL uma vez no Supabase, esta tela carrega vazia pra um
// solicitante (o Postgres devolve só as próprias linhas, mesmo pedindo
// tudo - RLS filtra antes do JS aqui rodar).

// Guarda a lista já filtrada por data (hoje) + status, ANTES do filtro de
// destino - usado tanto pra popular o dropdown de destinos quanto pra
// reaplicar o filtro sem buscar tudo de novo no Supabase (mesmo princípio
// de cacheAgendaCondutorDia em pages/agenda-condutor.js).
let cacheViagensDoDia = [];

async function abrirViagensDoDia() {
  esconderTodasTelas();
  document.getElementById('tela-viagens-do-dia').classList.remove('hidden');
  marcarAbaAtiva('viagens-do-dia');
  await carregarViagensDoDia();
}

// PEDIDO DO USUÁRIO: filtro por destino das viagens do dia - preenche o
// <select> só com os destinos que realmente aparecem nas viagens de hoje,
// preservando a seleção atual quando ela ainda existir na nova lista.
function _popularFiltroDestinoViagensDoDia(dados) {
  const sel = document.getElementById('filtro-viagens-do-dia-destino');
  if (!sel) return;
  const valorAtual = sel.value;
  const destinos = Array.from(new Set(dados.map(s => s.destino).filter(Boolean))).sort();
  sel.innerHTML = '<option value="">Todos os destinos</option>' +
    destinos.map(d => `<option value="${escHtml(d)}">${escHtml(d)}</option>`).join('');
  if (destinos.includes(valorAtual)) sel.value = valorAtual;
}

function aplicarFiltroViagensDoDia() {
  const destino = document.getElementById('filtro-viagens-do-dia-destino')?.value || '';
  const filtradas = destino ? cacheViagensDoDia.filter(s => s.destino === destino) : cacheViagensDoDia;
  renderizarViagensDoDia(filtradas);
}

async function carregarViagensDoDia() {
  const lista = document.getElementById('lista-viagens-do-dia');
  if (lista) lista.innerHTML = '<div class="text-center text-slate-500 py-8 text-sm">Carregando...</div>';

  try {
    // Mesmo princípio já usado na Agenda Geral do Condutor: carrega os
    // condutores uma vez (cache compartilhado, ver pages/minhas-
    // solicitacoes.js) pra poder mostrar NOME em vez de e-mail cru - a
    // policy de SELECT em "profiles" já libera isso pra qualquer usuário
    // autenticado.
    // CORREÇÃO (pedido do usuário, 5ª vez): listarCondutoresParaExibicao()
    // em vez de listarCondutores() - esta tela é só de EXIBIÇÃO (nunca
    // atribui motorista a nada), então não deve perder um condutor que
    // tenha sido desativado depois. Ver comentário completo em api.js.
    try { await carregarNomesUsuarios(); } catch (e) { /* mostra e-mail se falhar */ }
    {
      try { cacheCondutoresParaExibicao = await listarCondutoresParaExibicao(); } catch (e) { /* mostra e-mail se falhar */ }
    }

    // CORREÇÃO (pedido do usuário, "não carregou as viagens do dia"):
    // new Date().toISOString() usa o fuso UTC - no horário de Brasília
    // (UTC-3), das ~21h às 23h59 locais o relógio em UTC já virou pro dia
    // SEGUINTE, então "hoje" aqui virava amanhã e a busca saía vazia (sem
    // erro nenhum, só nenhuma viagem pra aquela data errada). Mesmo ajuste
    // já usado em outras telas (ver filtrarAgendaHoje() em agenda.js):
    // soma/subtrai o offset do fuso do navegador antes de extrair a data.
    const hojeISO = dataLocalISO();
    const dados = await buscarSolicitacoesPorData(hojeISO, hojeISO);
    // PEDIDO DO USUÁRIO ("carregar somente as viagens confirmadas e
    // canceladas do dia"): antes mostrava TODOS os status (Pendente/Em
    // Análise inclusive, que ainda nem têm motorista de verdade atribuído).
    const filtradas = (dados || []).filter(s => s.status === 'Confirmada' || s.status === 'Cancelada');
    cacheViagensDoDia = filtradas;
    _popularFiltroDestinoViagensDoDia(filtradas);
    aplicarFiltroViagensDoDia();
  } catch (e) {
    console.error('Erro ao carregar Viagens do Dia:', e);
    if (lista) {
      lista.innerHTML = `<div class="text-center text-red-500 py-8 text-sm">Erro ao carregar as viagens de hoje. <button class="btn-outline text-xs py-1.5 px-2.5 ml-2" onclick="carregarViagensDoDia()">Tentar de novo</button></div>`;
    }
    Components.Toast.error('Erro ao carregar viagens do dia');
  }
}

function _condutorInfoViagensDoDia(email) {
  if (!email) return '';
  const c = condutorPorEmail(typeof cacheCondutoresParaExibicao !== 'undefined' ? cacheCondutoresParaExibicao : [], email);
  const nome = c?.nome || email;
  return c?.telefone ? `${nome} · ${c.telefone}` : nome;
}

// CORREÇÃO (pedido do usuário: "ida em uma linha, volta em outra linha -
// mostrar o telefone do motorista - se for o mesmo motorista, 'Ida e Volta -
// nome do motorista'"): reaproveita o mesmo padrão de
// linhasEscalacaoCondutores() (pages/agenda-condutor.js), acrescentando o
// telefone do condutor em cada linha.
function _linhasMotoristaViagensDoDia(s) {
  const emailIda = s.condutor_ida || '';
  const emailVolta = s.condutor_volta || '';
  if (!emailIda && !emailVolta) return ['Sem motorista escalado'];
  if (emailIda && emailVolta && emailIda === emailVolta) {
    return [`Ida e Volta - ${escHtml(_condutorInfoViagensDoDia(emailIda))}`];
  }
  const linhas = [];
  if (emailIda) linhas.push(`Ida - ${escHtml(_condutorInfoViagensDoDia(emailIda))}`);
  if (emailVolta) linhas.push(`Volta - ${escHtml(_condutorInfoViagensDoDia(emailVolta))}`);
  return linhas;
}

function renderizarViagensDoDia(dados) {
  const lista = document.getElementById('lista-viagens-do-dia');
  const contador = document.getElementById('contador-viagens-do-dia');
  if (!lista) return;

  if (contador) contador.textContent = dados.length;

  if (!dados.length) {
    lista.innerHTML = '<p class="text-sm text-slate-400 py-10 text-center">Nenhuma viagem hoje.</p>';
    return;
  }

  // Ordena por horário de saída - mais cedo primeiro.
  const ordenados = [...dados].sort((a, b) => (a.hora_saida || '').localeCompare(b.hora_saida || ''));

  lista.innerHTML = ordenados.map(s => `
    <div class="trip-card ${classeCorBordaViagem(s.status)}">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="trip-time">${formatarHoraBR(s.hora_saida)}${s.hora_retorno ? ` <span class="text-slate-300">–</span> ${formatarHoraBR(s.hora_retorno)}` : ''}</p>
        </div>
        <span class="badge ${classeStatus(s.status)} shrink-0">${escHtml(s.status)}</span>
      </div>
      <div class="trip-route">
        <div class="trip-route-point origem"><span class="trip-route-label">Origem</span>${escHtml(s.origem || '—')}${htmlVerMapa(s.origem_mapa)}${htmlEnderecoPonto(s.origem, s.origem_mapa)}</div>
        <div class="trip-route-point destino"><span class="trip-route-label">Destino</span>${escHtml(s.destino || '—')}${htmlVerMapa(s.destino_mapa)}${htmlEnderecoPonto(s.destino, s.destino_mapa)}</div>
      </div>
      <div class="trip-meta-row">${IconesViagem.usuario}<span>${escHtml(nomeSolicitante(s))}${telefoneSolicitante(s) ? ` · ${escHtml(telefoneSolicitante(s))}` : ''}</span></div>
      ${_linhasMotoristaViagensDoDia(s).map(linha => `<div class="trip-meta-row">${IconesViagem.carro}<span>${linha}</span></div>`).join('')}
    </div>
  `).join('');
}

// Expor globalmente
window.abrirViagensDoDia = abrirViagensDoDia;
window.carregarViagensDoDia = carregarViagensDoDia;
window.aplicarFiltroViagensDoDia = aplicarFiltroViagensDoDia;
