// ============================================================
// MARKCARRO - Página: Agenda do Condutor
// ============================================================
// Por padrão mostra só as corridas do próprio condutor (Ida/Volta). Se o
// gestor liberou "Ver Agenda Geral" pra esse condutor (Gerenciar
// Condutores > coluna "Agenda Geral"), mostra TODAS as corridas do
// período, igual a tela de Agenda de Corridas do Admin - só que somente
// leitura (sem os botões de gerenciar).
//
// Antes o toggle "Ver Agenda Geral" salvava certinho no perfil
// (profiles.ver_agenda_geral), mas NADA aqui verificava esse campo - a
// tela sempre filtrava só pelas corridas do próprio condutor, então o
// motorista nunca via a agenda geral mesmo com a permissão liberada
// (parecia que o toggle "não salvava", mas na verdade salvava - só que
// não tinha efeito nenhum na leitura).
//
// IMPORTANTE: também depende da policy de RLS liberando o SELECT pro
// condutor nesse caso (ver supabase_agenda_geral_condutor.sql) - sem
// ela, o Postgres continua devolvendo só as próprias corridas mesmo
// pedindo tudo (RLS filtra antes do JS rodar).

// Guarda o resultado já filtrado por data+Confirmada+motorista atribuído,
// ANTES de aplicar os dropdowns de motorista/origem/destino - usado tanto
// pra repopular as opções dos 3 dropdowns quanto pra reaplicar o filtro
// deles sem precisar buscar tudo de novo no Supabase (ver
// popularFiltrosAgendaCondutor/aplicarFiltrosAgendaCondutor abaixo).
let cacheAgendaCondutorDia = [];

async function carregarAgendaCondutor() {
  if (!usuarioAtual) return;

  // PEDIDO DO USUÁRIO ("Agenda geral - filtro de data (somente uma data)"):
  // antes era um intervalo De/Até - agora é 1 campo de data só.
  const dataSelecionada = document.getElementById('agenda-condutor-data').value;
  const verTudo = !!usuarioAtual.ver_agenda_geral;

  // (título da tela agora é sempre "Agenda Geral" - o selo antigo ficou redundante)
  const thPapel = document.getElementById('th-agenda-condutor-papel');
  if (thPapel) thPapel.textContent = verTudo ? 'Condutor(es)' : 'Papel';

  Components.Loading.show(document.getElementById('tb-agenda-condutor'));
  const cards = document.getElementById('cards-agenda-condutor');
  if (cards) cards.innerHTML = '<div class="p-8 text-center text-slate-500 text-sm">Carregando...</div>';

  try {
    // Na Agenda Geral, carrega a lista de condutores (só uma vez) pra poder
    // mostrar o NOME de quem está escalado em cada corrida, em vez do
    // e-mail cru - a policy de SELECT em "profiles" já libera isso pra
    // qualquer usuário autenticado, não só admin.
    // CORREÇÃO (pedido do usuário, 5ª vez - "nome dos motoristas tem que
    // aparecer nos cards"): usa listarCondutoresParaExibicao() (sem filtro
    // de "ativo") em vez de listarCondutores() - ver comentário completo
    // dessa função em api.js. Também usa uma cache PRÓPRIA
    // (cacheCondutoresParaExibicao, compartilhada com Viagens do Dia,
    // Agenda de Corridas e Minhas Solicitações), separada de
    // cacheCondutores - que é preenchida (só com ativos) por outras telas
    // como o Dashboard do Gestor, e sendo a MESMA variável global, uma
    // vez preenchida ali "vencia" aqui também e nunca era recarregada.
    try { await carregarNomesUsuarios(); } catch (e) { /* mostra e-mail se falhar */ }
    if (verTudo) {
      try { cacheCondutoresParaExibicao = await listarCondutoresParaExibicao(); } catch (e) { /* mostra e-mail se falhar */ }
    }

    let dados;
    if (dataSelecionada) {
      dados = await buscarSolicitacoesPorData(dataSelecionada, dataSelecionada);
      if (!verTudo) {
        dados = (dados || []).filter(s =>
          mesmoEmail(s.condutor_ida, usuarioAtual.email) || mesmoEmail(s.condutor_volta, usuarioAtual.email)
        );
      }
    } else if (verTudo) {
      dados = await buscarTodasSolicitacoes();
    } else {
      dados = await buscarSolicitacoesPorCondutor(usuarioAtual.email);
    }
    // PEDIDO DO USUÁRIO ("Agenda geral - apresentar todas as solicitações
    // aprovadas e com motorista atribuído"): status Confirmada + condutor_ida
    // preenchido. Na prática confirmarSolicitacaoGestor() já exige
    // condutor_ida pra confirmar uma solicitação, então "condutor_ida"
    // vazio numa Confirmada não deveria acontecer - isso aqui é só uma
    // trava de segurança extra, garantindo direto na tela também.
    dados = (dados || []).filter(s => (s.status || 'Pendente') === 'Confirmada' && (!!s.condutor_ida || !!s.condutor_volta));

    // PEDIDO DO USUÁRIO ("Agenda Geral - não mostrar agendas passadas, salvo
    // se definido em data"): sem data escolhida, só de hoje em diante.
    if (!dataSelecionada) {
      const d = new Date();
      const hojeLocal = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      dados = dados.filter(s => (s.data_viagem || '') >= hojeLocal);
    }

    // PEDIDO DO USUÁRIO ("a Agenda Geral, quando vista por um Motoboy, deve
    // mostrar só as corridas de Motoboy"): quem tem Categoria = Motoboy
    // (mesma tela/toggle "Ver Agenda Geral" de sempre) só vê as próprias
    // entregas de Motoboy, não as corridas de Motorista misturadas junto.
    if (usuarioAtual.categoria === 'Motoboy') {
      dados = dados.filter(s => s.tipo_viagem === 'Motoboy');
    }

    cacheAgendaCondutorDia = dados;
    popularFiltrosAgendaCondutor(dados);
    renderizarAgendaCondutor(aplicarFiltrosAgendaCondutorLista(dados), verTudo);
  } catch (e) {
    console.error('Erro ao carregar agenda do condutor:', e);
    document.getElementById('tb-agenda-condutor').innerHTML = `<tr><td colspan="8" class="text-center text-red-500 py-8">Erro ao carregar agenda. <button class="btn-outline text-xs py-1.5 px-2.5 ml-2" onclick="carregarAgendaCondutor()">Tentar de novo</button></td></tr>`;
    if (cards) cards.innerHTML = '<div class="text-center text-red-500 py-8 text-sm">Erro ao carregar agenda.</div>';
    Components.Toast.error('Erro ao carregar agenda');
  }
}

// PEDIDO DO USUÁRIO: dropdowns de Motorista/Origem/Destino, com as opções
// vindas só das corridas da DATA SELECIONADA (não de todo o histórico) -
// preenche os 3 <select> com os valores realmente presentes em `dados`,
// preservando a seleção atual quando ela ainda existir na nova lista.
function popularFiltrosAgendaCondutor(dados) {
  const selMotorista = document.getElementById('agenda-condutor-filtro-motorista');
  const selOrigem = document.getElementById('agenda-condutor-filtro-origem');
  const selDestino = document.getElementById('agenda-condutor-filtro-destino');
  if (!selMotorista || !selOrigem || !selDestino) return;

  const valorMotorista = selMotorista.value;
  const valorOrigem = selOrigem.value;
  const valorDestino = selDestino.value;

  const emailsMotoristas = new Set();
  dados.forEach(s => {
    if (s.condutor_ida) emailsMotoristas.add(s.condutor_ida);
    if (s.condutor_volta) emailsMotoristas.add(s.condutor_volta);
  });
  const listaMotoristas = Array.from(emailsMotoristas)
    .map(email => ({ email, nome: _nomeCondutor(email) }))
    .sort((a, b) => a.nome.localeCompare(b.nome));

  selMotorista.innerHTML = '<option value="">Todos os motoristas</option>' +
    listaMotoristas.map(m => `<option value="${escHtml(m.email)}">${escHtml(m.nome)}</option>`).join('');
  if (listaMotoristas.some(m => m.email === valorMotorista)) selMotorista.value = valorMotorista;

  const origens = Array.from(new Set(dados.map(s => s.origem).filter(Boolean))).sort();
  selOrigem.innerHTML = '<option value="">Todas as origens</option>' +
    origens.map(o => `<option value="${escHtml(o)}">${escHtml(o)}</option>`).join('');
  if (origens.includes(valorOrigem)) selOrigem.value = valorOrigem;

  const destinos = Array.from(new Set(dados.map(s => s.destino).filter(Boolean))).sort();
  selDestino.innerHTML = '<option value="">Todos os destinos</option>' +
    destinos.map(d => `<option value="${escHtml(d)}">${escHtml(d)}</option>`).join('');
  if (destinos.includes(valorDestino)) selDestino.value = valorDestino;
}

// Aplica os 3 dropdowns sobre a lista já carregada (sem nova chamada ao
// Supabase) - o filtro por motorista casa tanto condutor_ida quanto
// condutor_volta (pedido do usuário: "apresentará as solicitações da data
// selecionada, atribuídas ao motorista filtrado").
function aplicarFiltrosAgendaCondutorLista(dados) {
  const motorista = document.getElementById('agenda-condutor-filtro-motorista')?.value || '';
  const origem = document.getElementById('agenda-condutor-filtro-origem')?.value || '';
  const destino = document.getElementById('agenda-condutor-filtro-destino')?.value || '';

  let filtrados = dados;
  if (motorista) filtrados = filtrados.filter(s => mesmoEmail(s.condutor_ida, motorista) || mesmoEmail(s.condutor_volta, motorista));
  if (origem) filtrados = filtrados.filter(s => s.origem === origem);
  if (destino) filtrados = filtrados.filter(s => s.destino === destino);
  return filtrados;
}

function aplicarFiltrosAgendaCondutor() {
  const verTudo = !!usuarioAtual?.ver_agenda_geral;
  renderizarAgendaCondutor(aplicarFiltrosAgendaCondutorLista(cacheAgendaCondutorDia), verTudo);
}

function papelDoCondutor(s) {
  return mesmoEmail(s.condutor_ida, usuarioAtual.email) && mesmoEmail(s.condutor_volta, usuarioAtual.email)
    ? 'Ida e Volta'
    : mesmoEmail(s.condutor_ida, usuarioAtual.email) ? 'Ida' : 'Volta';
}

// Na Agenda Geral a corrida pode nem ser do condutor logado - mostra quem
// está escalado (nome, se já tiver sido carregado em cacheCondutores;
// senão o e-mail mesmo) em vez de "Ida"/"Volta" relativos a "eu".
function _nomeCondutor(email) {
  if (!email) return '';
  const c = condutorPorEmail(typeof cacheCondutoresParaExibicao !== 'undefined' ? cacheCondutoresParaExibicao : [], email);
  return c?.nome || email;
}

// CORREÇÃO (pedido do usuário: "apresentar nome e telefone do motorista de
// ida e de volta"): mesmo nome de _nomeCondutor(), acrescentando o telefone
// (igual ao padrão já usado em Viagens do Dia - _condutorInfoViagensDoDia).
function _nomeTelefoneCondutor(email) {
  if (!email) return '';
  const c = condutorPorEmail(typeof cacheCondutoresParaExibicao !== 'undefined' ? cacheCondutoresParaExibicao : [], email);
  const nome = c?.nome || email;
  return c?.telefone ? `${nome} · ${c.telefone}` : nome;
}

function papelOuEscalacao(s, verTudo) {
  if (!verTudo) return papelDoCondutor(s);
  const partes = [];
  if (s.condutor_ida) partes.push(`Ida: ${_nomeCondutor(s.condutor_ida)}`);
  if (s.condutor_volta) partes.push(`Volta: ${_nomeCondutor(s.condutor_volta)}`);
  return partes.join(' · ') || '—';
}

// CORREÇÃO (pedido do usuário: "motorista de ida em uma linha, de volta em
// outra linha - se ida e volta for o mesmo motorista mencionar o nome 1
// vez"): usada na Agenda Geral (verTudo) no lugar de papelOuEscalacao() -
// devolve uma LINHA por motorista escalado, em vez de "Ida: X · Volta: Y"
// tudo espremido na mesma linha; quando o mesmo motorista está escalado
// pra Ida e Volta, devolve uma linha só ("Ida e Volta: Nome") em vez de
// repetir o mesmo nome 2 vezes.
function linhasEscalacaoCondutores(s) {
  const emailIda = s.condutor_ida || '';
  const emailVolta = s.condutor_volta || '';
  if (!emailIda && !emailVolta) return ['—'];
  if (emailIda && emailVolta && mesmoEmail(emailIda, emailVolta)) {
    return [`Ida e Volta: ${_nomeTelefoneCondutor(emailIda)}`];
  }
  const linhas = [];
  if (emailIda) linhas.push(`Ida: ${_nomeTelefoneCondutor(emailIda)}`);
  if (emailVolta) linhas.push(`Volta: ${_nomeTelefoneCondutor(emailVolta)}`);
  return linhas;
}

function renderizarAgendaCondutor(dados, verTudo) {
  const tbody = document.getElementById('tb-agenda-condutor');
  const cards = document.getElementById('cards-agenda-condutor');

  if (!dados.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-slate-500 py-8">Nenhuma corrida</td></tr>';
    if (cards) cards.innerHTML = '<div class="text-center text-slate-500 py-8 text-sm">Nenhuma corrida encontrada.</div>';
    return;
  }

  // PEDIDO DO USUÁRIO ("agenda geral - ordenar cronologicamente pelo
  // horário da saída"): antes a lista vinha na ordem crua do banco - agora
  // ordena por data da viagem e, dentro do mesmo dia, por hora de saída.
  dados = [...dados].sort((a, b) => {
    const dataA = a.data_viagem || '';
    const dataB = b.data_viagem || '';
    if (dataA !== dataB) return dataA < dataB ? -1 : 1;
    const horaA = a.hora_saida || '';
    const horaB = b.hora_saida || '';
    return horaA < horaB ? -1 : horaA > horaB ? 1 : 0;
  });

  // PEDIDO DO USUÁRIO ("agenda geral - apresentar os agendamentos de hoje
  // para hoje, no mesmo formato descritos acima" - mesmo destaque já usado
  // em Dashboard/Painel do Dia pra agendamento feito HOJE pra viagem de
  // HOJE): mesma lógica de ehUltimaHora usada em dashboard-condutor.js e
  // painel-dia.js.
  function ehUltimaHoraCondutor(s) {
    return (s.data_solicitacao || '').slice(0, 10) === s.data_viagem;
  }

  tbody.innerHTML = dados.map(s => {
    const ultimaHora = ehUltimaHoraCondutor(s);
    return `
    <tr${ultimaHora ? ' style="border-left:3px solid #FF914D; background:#fff7ed;"' : ''}>
      <td>${formatarDataBR(s.data_viagem)}</td>
      <td>${formatarHoraBR(s.hora_saida)}</td>
      <td>${formatarHoraBR(s.hora_retorno)}</td>
      <td>${escHtml(s.origem)} → ${escHtml(s.destino)}${ultimaHora ? '<div class="text-xs font-semibold" style="color:#c2410c;">⚠️ Última hora - agendada hoje para hoje</div>' : ''}</td>
      <td>${escHtml(nomeSolicitante(s))}</td>
      <td>${verTudo ? linhasEscalacaoCondutores(s).map(escHtml).join('<br>') : escHtml(papelOuEscalacao(s, verTudo))}</td>
      <td>${escHtml(s.justificativa || '')}</td>
      <td><span class="badge ${classeStatus(s.status)}">${escHtml(s.status)}</span></td>
    </tr>
  `;
  }).join('');

  if (cards) {
    cards.innerHTML = dados.map(s => {
      const ultimaHora = ehUltimaHoraCondutor(s);
      const classeCardFinal = ultimaHora ? '' : classeCorBordaViagem(s.status);
      const estiloUltimaHora = ultimaHora ? ' style="border-left-color:#FF914D; background:#fff7ed;"' : '';
      const avisoUltimaHoraHTML = ultimaHora
        ? `<div class="trip-meta-row" style="color:#c2410c;"><span aria-hidden="true">⚠️</span><span class="font-semibold">Atribuição de última hora - agendada hoje para hoje</span></div>` : '';
      return `
      <div class="trip-card ${classeCardFinal}"${estiloUltimaHora}>
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="trip-time">${formatarHoraBR(s.hora_saida)}${s.hora_retorno ? ` <span class="text-slate-300">–</span> ${formatarHoraBR(s.hora_retorno)}` : ''}</p>
            <p class="text-xs text-slate-500 mt-0.5">${formatarDataBR(s.data_viagem)}</p>
          </div>
          <span class="badge ${classeStatus(s.status)} shrink-0">${escHtml(s.status)}</span>
        </div>
        ${avisoUltimaHoraHTML}
        <span class="trip-tag mt-2 inline-block">${verTudo ? 'Agenda Geral' : escHtml(papelOuEscalacao(s, verTudo))}</span>
        <div class="trip-route">
          <div class="trip-route-point origem">
            <span class="trip-route-label">Origem</span>${escHtml(s.origem || '—')}${htmlVerMapa(s.origem_mapa)}${htmlEnderecoPonto(s.origem, s.origem_mapa)}
          </div>
          <div class="trip-route-point destino">
            <span class="trip-route-label">Destino</span>${escHtml(s.destino || '—')}${htmlVerMapa(s.destino_mapa)}${htmlEnderecoPonto(s.destino, s.destino_mapa)}
          </div>
        </div>
        ${verTudo ? linhasEscalacaoCondutores(s).map(linha => `<div class="trip-meta-row">${IconesViagem.carro}<span>${escHtml(linha)}</span></div>`).join('') : ''}
        <div class="trip-meta-row">${IconesViagem.usuario}<span>${escHtml(nomeSolicitante(s))}${telefoneSolicitante(s) ? ` · ${escHtml(telefoneSolicitante(s))}` : ''}</span></div>
        <div class="trip-meta-row">${IconesViagem.passageiros}<span>${s.qtd_pessoas || 1} passageiro${(s.qtd_pessoas || 1) === 1 ? '' : 's'}</span></div>
        ${s.justificativa ? `<div class="trip-meta-row"><span class="italic">${escHtml(s.justificativa)}</span></div>` : ''}
      </div>
    `;
    }).join('');
  }
}

function limparFiltroAgendaCondutor() {
  document.getElementById('agenda-condutor-data').value = '';
  const selMotorista = document.getElementById('agenda-condutor-filtro-motorista');
  const selOrigem = document.getElementById('agenda-condutor-filtro-origem');
  const selDestino = document.getElementById('agenda-condutor-filtro-destino');
  if (selMotorista) selMotorista.value = '';
  if (selOrigem) selOrigem.value = '';
  if (selDestino) selDestino.value = '';
  carregarAgendaCondutor();
}

// PEDIDO DO USUÁRIO ("coloque o botão hoje para filtro de data")
function filtrarAgendaCondutorHoje() {
  document.getElementById('agenda-condutor-data').value = dataLocalISO();
  carregarAgendaCondutor();
}

function filtrarAgendaCondutorAmanha() {
  document.getElementById('agenda-condutor-data').value = diaBrasilia(1);
  carregarAgendaCondutor();
}

// Expor globalmente
window.carregarAgendaCondutor = carregarAgendaCondutor;
window.limparFiltroAgendaCondutor = limparFiltroAgendaCondutor;
window.filtrarAgendaCondutorHoje = filtrarAgendaCondutorHoje;
window.filtrarAgendaCondutorAmanha = filtrarAgendaCondutorAmanha;
window.aplicarFiltrosAgendaCondutor = aplicarFiltrosAgendaCondutor;
