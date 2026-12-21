// ============================================================
// MARKCARRO - Página: Painel do Dia (Condutor)
// ============================================================
// Antes, esta tela não existia: nem HTML (tela-painel-dia) nem lógica real
// (app.js só tinha um placeholder "Em desenvolvimento" para
// carregarPainelDoDia). Como é a TELA INICIAL de todo condutor logo após o
// login (ver carregarPainelPorPerfil em pages/login.js), o app quebrava
// exatamente no momento em que um motorista entrava. Esta é a implementação
// real: mostra as corridas de HOJE em que o condutor logado está escalado
// (ida e/ou volta), pensada pra ser a primeira coisa que ele vê no celular.
// ============================================================

// Guarda as corridas de hoje deste condutor - reaproveitado por
// reportarPaneMecanicaGeral() (botão único no topo) pra avisar os
// solicitantes das corridas de hoje ainda não realizadas.
let cachePainelDiaHoje = [];

async function carregarPainelDoDia() {
  if (!usuarioAtual) return;

  const hojeISO = dataLocalISO();
  try { await carregarNomesUsuarios(); } catch (e) { /* mostra e-mail se falhar */ }
  const elData = document.getElementById('painel-dia-data');
  if (elData) {
    elData.textContent = new Date(hojeISO + 'T00:00:00').toLocaleDateString('pt-BR', {
      weekday: 'long', day: '2-digit', month: 'long'
    });
  }

  const lista = document.getElementById('lista-painel-dia');
  if (lista) lista.innerHTML = '<div class="p-8 text-center text-slate-500 text-sm">Carregando corridas de hoje...</div>';

  // PEDIDO DO USUÁRIO ("no app do motoboy, deverão ser exibidas todas as
  // agendas do dia, independente de atribuição de piloto - mostrar somente
  // solicitações para motoboy daquela data"): quem tem Categoria = Motoboy
  // não vê só as entregas atribuídas a si mesmo (como um Motorista comum
  // veria) - vê TODAS as solicitações de Motoboy de hoje, de qualquer
  // condutor (ou nenhum ainda) - mesmo princípio de "toda a organização"
  // já usado em Viagens do Dia (pages/viagens-do-dia.js), só filtrado por
  // Tipo em vez de por unidade/setor. Substitui o Painel do Dia comum
  // (mesma tela/aba) nesse caso - não é uma aba nova.
  const ehMotoboy = usuarioAtual.categoria === 'Motoboy';

  try {
    if (ehMotoboy) {
      // Nomes de exibição de quem está escalado em cada entrega (pode nem
      // ser quem está logado - ver papel/_nomeCondutorPainelDia mais
      // abaixo) - mesmo princípio de cacheCondutoresParaExibicao já usado
      // em Viagens do Dia e Agenda Geral.
      {
        try { cacheCondutoresParaExibicao = await listarCondutoresParaExibicao(); } catch (e) { /* mostra e-mail se falhar */ }
      }
      const todasHoje = await buscarSolicitacoesPorData(hojeISO, hojeISO);
      const doMotoboy = (todasHoje || []).filter(s => s.tipo_viagem === 'Motoboy');
      doMotoboy.sort((a, b) => (a.hora_saida || '').localeCompare(b.hora_saida || ''));
      cachePainelDiaHoje = doMotoboy;
      if (typeof kmaCarregarEstadoPainel === 'function') await kmaCarregarEstadoPainel(hojeISO);
      renderizarPainelDoDia(doMotoboy);
      await atualizarResumoKmHoje(hojeISO);
      return;
    }

    const [todasHoje, boraLaResultado] = await Promise.allSettled([
      buscarSolicitacoesPorData(hojeISO, hojeISO),
      usuarioAtual.placa ? buscarAgendaBoraLa(hojeISO, hojeISO) : Promise.resolve([])
    ]);

    if (todasHoje.status === 'rejected') throw todasHoje.reason;
    const minhas = (todasHoje.value || []).filter(s =>
      mesmoEmail(s.condutor_ida, usuarioAtual.email) || mesmoEmail(s.condutor_volta, usuarioAtual.email)
    );

    // PEDIDO DO USUÁRIO ("trabalhe o app do markcarro, pois não carregou as
    // informações do bora-la - replique as mesmas informações do card do
    // bora la"): mescla, na MESMA lista (ordenada por horário), as corridas
    // do Bora Lá com a mesma placa deste condutor - só entra se o perfil
    // tiver placa cadastrada. Se o Bora Lá estiver fora do ar, não trava a
    // tela: só mostra as corridas do MarkCarro mesmo (mesmo padrão já usado
    // na Agenda Combinada do Admin).
    let doBoraLa = [];
    if (boraLaResultado.status === 'fulfilled') {
      doBoraLa = (boraLaResultado.value || [])
        .filter(l => mesmaPlaca(l.placa, usuarioAtual.placa));
    } else if (usuarioAtual.placa) {
      console.error('Erro ao carregar agenda do Bora Lá (painel do dia):', boraLaResultado.reason);
    }

    const combinadas = [...minhas, ...doBoraLa];
    combinadas.sort((a, b) => (a.hora_saida || '').localeCompare(b.hora_saida || ''));
    cachePainelDiaHoje = minhas; // pane mecânica só avisa solicitantes do MarkCarro

    if (typeof kmaCarregarEstadoPainel === 'function') await kmaCarregarEstadoPainel(hojeISO);
    renderizarPainelDoDia(combinadas);
    await atualizarResumoKmHoje(hojeISO);
  } catch (e) {
    console.error('Erro ao carregar painel do dia:', e);
    if (lista) lista.innerHTML = '<div class="p-8 text-center text-red-500 text-sm">Erro ao carregar. Puxe pra baixo pra tentar de novo.</div>';
    Components.Toast.error('Erro ao carregar corridas de hoje');
  }
}

function _nomeCondutorPainelDia(email) {
  if (!email) return '';
  const c = condutorPorEmail(typeof cacheCondutoresParaExibicao !== 'undefined' ? cacheCondutoresParaExibicao : [], email);
  return c?.nome || email;
}

function renderizarPainelDoDia(lista) {
  const container = document.getElementById('lista-painel-dia');
  const contador = document.getElementById('painel-dia-contador');
  if (!container) return;

  if (contador) {
    contador.textContent = lista.length === 0
      ? 'Nenhuma corrida hoje'
      : lista.length === 1 ? '1 corrida hoje' : `${lista.length} corridas hoje`;
  }

  if (!lista.length) {
    const ehMotoboyVazio = usuarioAtual?.categoria === 'Motoboy';
    container.innerHTML = `
      <div class="text-center py-12 px-4">
        <div class="text-4xl mb-2">${ehMotoboyVazio ? '🏍️' : '🚗'}</div>
        <p class="text-slate-500 text-sm">${ehMotoboyVazio ? 'Nenhuma entrega de Motoboy hoje.' : 'Nenhuma corrida atribuída pra você hoje.'}</p>
      </div>
    `;
    return;
  }

  // PEDIDO DO USUÁRIO (Motoboy: "todas as agendas do dia, independente de
  // atribuição de piloto"): quem vê esta lista é Categoria = Motoboy - a
  // "lista" já vem com TODAS as entregas de Motoboy de hoje (ver
  // carregarPainelDoDia), não só as atribuídas a quem está logado, então o
  // rótulo "Ida"/"Volta" (relativo a "eu") não faz sentido aqui - mostra
  // quem está escalado (ou "Sem motoboy atribuído"), mesmo princípio da
  // Agenda Geral (pages/agenda-condutor.js).
  const ehMotoboyView = usuarioAtual.categoria === 'Motoboy';

  container.innerHTML = lista.map(s => {
    const doBoraLa = s.sistema === 'bora_la';
    const ehMotoboyItem = !doBoraLa && s.tipo_viagem === 'Motoboy';
    // PEDIDO DO USUÁRIO ("replique as mesmas informações do card do bora
    // la"): corrida do Bora Lá usa o mesmo card, só com origem/destino/
    // solicitante/telefone/passageiros já vindos prontos da Edge Function
    // (agenda-veiculos) - status sempre "Confirmada" porque ela só devolve
    // corridas já ocupando a van (approved/in_transit/completed lá).
    // PEDIDO DO USUÁRIO ("o texto 'Bora lá' aparece abaixo do horário e com
    // o carrinho - manter com o carrinho"): o badge 🚐 Bora Lá (acima) já
    // identifica a origem da corrida - não repete mais "Bora Lá" de novo,
    // sem ícone, na etiqueta de baixo (só Ida/Ida e Volta/Volta continuam
    // usando essa etiqueta, pra corrida do próprio MarkCarro).
    const papel = doBoraLa ? null : ehMotoboyView
      ? (s.condutor_ida ? `Motoboy: ${_nomeCondutorPainelDia(s.condutor_ida)}` : 'Sem motoboy atribuído')
      : (mesmoEmail(s.condutor_ida, usuarioAtual.email) && mesmoEmail(s.condutor_volta, usuarioAtual.email)
        ? 'Ida e Volta'
        : mesmoEmail(s.condutor_ida, usuarioAtual.email) ? 'Ida' : 'Volta');
    // Para o motorista, cancelamento (pelo solicitante = "Desprezado", ou pela gestão = "Cancelada") aparece como "Cancelada".
    const ehCancelado = !doBoraLa && (s.status === 'Desprezado' || s.status === 'Cancelada');
    const statusExibido = doBoraLa ? 'Confirmada' : (ehCancelado ? 'Cancelada' : s.status);
    // origem/destino/qtd_pessoas já vêm com os mesmos nomes de campo dos 2
    // lados (solicitacoes do MarkCarro e agenda-veiculos do Bora Lá).
    const solicitante = escHtml(doBoraLa ? (s.nome_solicitante || '') : nomeSolicitante(s));
    const telefone = escHtml(doBoraLa ? s.telefone_solicitante : telefoneSolicitante(s));

    // PEDIDO DO USUÁRIO ("troque a cor do destaque do bora lá pra azul -
    // mantenha o carrinho"): corrida do Bora Lá usa a faixa/badge azul já
    // existentes no app (trip-card-em-analise / badge-em-analise), em vez da
    // cor de "Confirmada" (verde) - só uma escolha visual, não muda status
    // real de nada. O 🚐 continua no badge.
    const classeBorda = doBoraLa ? 'trip-card-em-analise' : classeCorBordaViagem(statusExibido);
    const classeBadge = doBoraLa ? 'badge-em-analise' : classeStatus(statusExibido);

    // PEDIDO DO USUÁRIO ("mostrar o status da viagem - trazer o texto e
    // demais informações: endereço da origem e destino, número de viagens,
    // atf e status, vide print"): quando a Edge Function do Bora Lá já
    // manda esses campos (situacao_label, atf_label, numero_viagens,
    // endereco_origem, endereco_destino - versão nova do agenda-veiculos),
    // mostra tudo igual ao card nativo do motorista lá. Em versão antiga da
    // function (campos ainda não existem), some sozinho sem quebrar nada.
    const situacaoBoraLaHTML = doBoraLa && s.situacao_label
      ? `<div class="mt-1 text-xs font-bold text-emerald-700">${escHtml(s.situacao_label)}</div>` : '';
    const enderecoOrigemHTML = doBoraLa && s.endereco_origem
      ? `<div class="text-xs text-slate-500">${escHtml(s.endereco_origem)}</div>` : '';
    const enderecoDestinoHTML = doBoraLa && s.endereco_destino
      ? `<div class="text-xs text-slate-500">${escHtml(s.endereco_destino)}</div>` : '';
    const numeroViagensHTML = doBoraLa && s.numero_viagens
      ? `<div class="rounded-lg bg-emerald-50 px-3 py-2 text-left text-sm font-bold text-emerald-800">Número de viagens: ${String(s.numero_viagens).padStart(2, '0')}</div>` : '';
    const atfHTML = doBoraLa && s.atf_label
      ? `<div class="trip-meta-row"><span class="text-slate-400">ATF:</span> ${escHtml(s.atf_label)}</div>` : '';

    // PEDIDO DO USUÁRIO ("a viagem criada hoje para hoje mesmo apresenta
    // destaque em dashboards - manter - dar o mesmo formato nesse tipo de
    // agendamento na aba HOJE"): mesmo destaque (borda/fundo laranja + aviso)
    // já usado no Dashboard do Condutor (pages/dashboard-condutor.js:
    // renderizarViagensHojeDashCond) - só se aplica a corrida do próprio
    // MarkCarro (Bora Lá não manda "data_solicitacao").
    const ehUltimaHora = !doBoraLa && (s.data_solicitacao || '').slice(0, 10) === s.data_viagem;
    const classeCardFinal = ehUltimaHora ? '' : classeBorda;
    const estiloUltimaHora = ehUltimaHora ? ' style="border-left-color:#FF914D; background:#fff7ed;"' : '';
    const avisoUltimaHoraHTML = ehUltimaHora
      ? `<div class="trip-meta-row" style="color:#c2410c;"><span aria-hidden="true">⚠️</span><span class="font-semibold">Atribuição de última hora - agendada hoje para hoje</span></div>` : '';

    return `
      <div class="trip-card ${ehMotoboyItem ? 'trip-card-motoboy' : classeCardFinal} animate-fade-in"${estiloUltimaHora}>
        <div class="flex items-start justify-between gap-2">
          <p class="trip-time">${formatarHoraBR(s.hora_saida)}${s.hora_retorno ? ` <span class="text-slate-300">–</span> ${formatarHoraBR(s.hora_retorno)}` : ''}</p>
          <span class="badge ${classeBadge} shrink-0">${doBoraLa ? '🚐 Bora Lá' : statusExibido}</span>
        </div>
        ${ehMotoboyItem ? '<span class="badge-motoboy-destaque mt-2 inline-block">🏍️ MOTOBOY</span>' : ''}
        ${avisoUltimaHoraHTML}
        ${papel ? `<span class="trip-tag mt-2 inline-block">${papelIdaVoltaHtml(papel)}</span>` : ''}
        ${situacaoBoraLaHTML}
        <div class="trip-route">
          <div class="trip-route-point origem">
            <span class="trip-route-label">Origem</span>${escHtml(s.origem || '—')}${htmlVerMapa(s.origem_mapa)}${htmlEnderecoPonto(s.origem, s.origem_mapa)}
            ${enderecoOrigemHTML}
          </div>
          <div class="trip-route-point destino">
            <span class="trip-route-label">Destino</span>${escHtml(s.destino || '—')}${htmlVerMapa(s.destino_mapa)}${htmlEnderecoPonto(s.destino, s.destino_mapa)}
            ${enderecoDestinoHTML}
          </div>
        </div>
        <div class="trip-meta-row">${IconesViagem.usuario}<span>${solicitante}${telefone ? ` · ${telefone}` : ''}</span></div>
        ${ehMotoboyItem
          ? `<div class="trip-meta-row"><span class="icone-moto-motoboy" aria-hidden="true">🏍️</span><span>${s.qtd_pessoas || 1} documento${(s.qtd_pessoas || 1) === 1 ? '' : 's'}</span></div>`
          : `<div class="trip-meta-row">${IconesViagem.passageiros}<span>${s.qtd_pessoas || 1} passageiro${(s.qtd_pessoas || 1) === 1 ? '' : 's'}</span></div>`}
        ${numeroViagensHTML}
        ${atfHTML}
        ${s.justificativa ? `<div class="trip-meta-row"><span class="italic">${escHtml(s.justificativa)}</span></div>` : ''}
        ${doBoraLa ? '' : `<div class="kma-slot" data-sol="${escHtml(String(s.id))}"></div>`}
      </div>
    `;
  }).join('');
  if (typeof kmaRenderizarSlotsPainel === 'function') kmaRenderizarSlotsPainel();
}

// Mostra rapidamente se o condutor já lançou o KM inicial/final de hoje,
// como lembrete na própria tela inicial (evita esquecer de registrar).
async function atualizarResumoKmHoje(hojeISO) {
  const el = document.getElementById('painel-dia-km-status');
  if (!el || !usuarioAtual) return;
  // Km por viagem (módulo km-avaliacoes.js): mostra o resumo do dia com os
  // botões de entrada, encerramento e pedido de correção.
  if (typeof kmaAtualizarResumoDia === 'function') { await kmaAtualizarResumoDia(hojeISO); return; }
  try {
    const registro = await buscarKM_porData(usuarioAtual.email, hojeISO);
    if (!registro) {
      el.innerHTML = '⏳ Você ainda não registrou o KM inicial de hoje.';
      el.className = 'text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3';
    } else if (!registro.km_final) {
      el.innerHTML = `✅ KM inicial (${registro.km_inicial}) registrado. Falta o KM final ao fim do dia.`;
      el.className = 'text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 mb-3';
    } else {
      el.innerHTML = `✅ KM de hoje completo: ${registro.km_final - registro.km_inicial} km rodados.`;
      el.className = 'text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-3';
    }
  } catch (e) {
    el.classList.add('hidden');
  }
}

function puxarParaAtualizarPainelDia() {
  carregarPainelDoDia();
}

// Pane mecânica - botão único no topo do app (perfil Condutor - ver
// #btn-pane-topo-condutor no cabeçalho, index.html). Substituiu o botão que
// existia em cada card de viagem (pedido do usuário: "tirar do card -
// colocar no topo").
//
// REGRA DE DISPARO (pedido do usuário, com exemplo): ao clicar às 10h,
// avisa os solicitantes das viagens de HOJE cuja ida OU volta seja a partir
// de 10:01 (ou seja, T + 1 minuto em diante) - uma viagem com ida às 9h (já
// passou) e volta às 11h (futuro) deve gerar UMA ÚNICA notificação pro
// solicitante dela, nunca duas (uma por perna) - por isso o filtro abaixo
// roda sobre as SOLICITAÇÕES (uma por linha), não sobre idas/voltas
// separadas, e o .map() de notificação só cria 1 criarNotificacao() por
// solicitação afetada. O admin recebe 1 notificação consolidada do evento
// inteiro via notificarTodosGestores() (1 chamada só, não por corrida).
async function reportarPaneMecanicaGeral() {
  if (!confirm('Confirma o registro de pane mecânica? A gestão e os solicitantes das corridas de hoje ainda não realizadas serão avisados agora.')) return;

  const nomeCondutor = usuarioAtual?.nome || usuarioAtual?.email || 'Condutor';
  const agora = new Date();
  const limiar = new Date(agora.getTime() + 60000); // T + 1 minuto
  const hojeISO = dataLocalISO();

  try {
    const afetadas = (cachePainelDiaHoje || []).filter(s => {
      const horaSaida = s.hora_saida ? new Date(`${hojeISO}T${s.hora_saida.substring(0, 5)}:00`) : null;
      const horaRetorno = s.hora_retorno ? new Date(`${hojeISO}T${s.hora_retorno.substring(0, 5)}:00`) : null;
      return (horaSaida && horaSaida >= limiar) || (horaRetorno && horaRetorno >= limiar);
    });

    // Uma notificação por SOLICITAÇÃO afetada (não uma por ida + uma por
    // volta) - ver comentário grande acima da função.
    await Promise.all(afetadas.map(s => {
      if (!s.email_solicitante) return Promise.resolve();
      return criarNotificacao({
        email_destinatario: s.email_solicitante,
        tipo: 'pane_mecanica',
        mensagem: `Sua viagem das ${formatarHoraBR(s.hora_saida)} pode atrasar: pane mecânica reportada pelo condutor.`,
        lida: false
      }).catch(e => console.warn('Erro ao notificar solicitante afetado:', e));
    }));

    // Única notificação consolidada pra gestão (1 chamada, não 1 por corrida).
    await notificarTodosGestores(
      `Pane mecânica reportada por ${nomeCondutor}.` + (afetadas.length ? ` ${afetadas.length} corrida(s) de hoje a partir de agora foram avisadas.` : ' Nenhuma corrida a partir de agora pra avisar hoje.'),
      'pane_mecanica'
    );
    Components.Toast.success('Pane registrada. Solicitante(s) e gestão foram avisados.');
  } catch (e) {
    console.error('Erro ao reportar pane mecânica geral:', e);
    Components.Toast.error('Não foi possível registrar a pane agora. Tente de novo.');
  }
}

// Expor globalmente
window.carregarPainelDoDia = carregarPainelDoDia;
window.puxarParaAtualizarPainelDia = puxarParaAtualizarPainelDia;
window.reportarPaneMecanicaGeral = reportarPaneMecanicaGeral;
