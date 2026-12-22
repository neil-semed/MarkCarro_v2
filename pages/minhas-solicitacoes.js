// ============================================================
// MARKCARRO - Página: Minhas Solicitações (Solicitante)
// ============================================================
// Reescrita mobile-first: além da tabela (desktop), agora tem uma versão em
// cards pra tela pequena, filtro por status, exportação real em Excel
// (usando a biblioteca SheetJS que já estava carregada no index.html mas
// nunca era usada) e o gráfico de Pareto (o canvas já existia no HTML, mas
// nenhum arquivo .js desenhava nada nele).

let cacheMinhasSolicitacoes = [];
// cacheCondutoresParaExibicao agora é global, declarada em app.js (ver
// comentário lá) - passou a ser reaproveitada também por Viagens do Dia,
// Agenda de Corridas e Agenda Geral do Condutor, não só por esta tela.

// PEDIDO DO USUÁRIO ("responsável pelo setor... vê, edita e cancela as
// solicitações de todo o setor"): cache e estado do card "Solicitações do
// Setor", que só aparece pra quem estiver marcado como responsável (ver
// verificarResponsavelSetor() abaixo).
let cacheSolicitacoesSetor = [];
let infoResponsavelSetorAtual = null; // {unidade, setor} ou null

async function carregarMinhasSolicitacoes() {
  if (!usuarioAtual) return;
  const tbody = document.getElementById('tb-minhas-solicitacoes');
  const cards = document.getElementById('cards-minhas-solicitacoes');
  Components.Loading.show(tbody);
  if (cards) cards.innerHTML = '<div class="p-8 text-center text-slate-500 text-sm">Carregando...</div>';

  try {
    const [dados, condutores] = await Promise.all([
      buscarSolicitacoesPorEmail(usuarioAtual.email),
      listarCondutoresParaExibicao().catch(() => [])
    ]);
    cacheMinhasSolicitacoes = dados || [];
    cacheCondutoresParaExibicao = condutores || [];
    if (typeof kmaCarregarEstadoSolicitante === 'function') await kmaCarregarEstadoSolicitante(cacheMinhasSolicitacoes);
    aplicarFiltroMinhasSolicitacoes();
  } catch (e) {
    Components.Toast.error('Erro ao carregar solicitações');
  }

  verificarResponsavelSetor();
}

// PEDIDO DO USUÁRIO ("responsável pelo setor... só no computador/
// navegador, não modifique o apk"): mostra o card "Solicitações do Setor"
// só quando o e-mail logado estiver marcado como responsável de algum
// setor (tabelas_apoio.email - ver gerenciar-usuarios.js) E a página não
// estiver rodando dentro do app instalado (mesma checagem de
// Capacitor.isNativePlatform() já usada no index.html pro banner do APK/
// escala do login) - sem mexer em nada do projeto mobile/Capacitor, essa
// tela simplesmente nunca aparece lá dentro.
async function verificarResponsavelSetor() {
  const card = document.getElementById('card-solicitacoes-setor');
  if (!card || !usuarioAtual) return;

  const dentroDoAppInstalado = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  if (dentroDoAppInstalado) {
    card.classList.add('hidden');
    return;
  }

  try {
    infoResponsavelSetorAtual = await buscarSetorResponsavelPorEmail(usuarioAtual.email);
  } catch (e) {
    console.error('Erro ao verificar responsável pelo setor:', e);
    infoResponsavelSetorAtual = null;
  }

  if (!infoResponsavelSetorAtual) {
    card.classList.add('hidden');
    return;
  }

  card.classList.remove('hidden');
  const rotulo = document.getElementById('rotulo-setor-responsavel');
  if (rotulo) rotulo.textContent = `${infoResponsavelSetorAtual.setor} - ${infoResponsavelSetorAtual.unidade}`;
  await carregarSolicitacoesSetor();
}

async function carregarSolicitacoesSetor() {
  if (!infoResponsavelSetorAtual) return;
  const tbody = document.getElementById('tb-solicitacoes-setor');
  if (!tbody) return;
  Components.Loading.show(tbody);
  try {
    cacheSolicitacoesSetor = await buscarSolicitacoesPorSetor(infoResponsavelSetorAtual.unidade, infoResponsavelSetorAtual.setor) || [];
    renderizarSolicitacoesSetor();
  } catch (e) {
    console.error('Erro ao carregar solicitações do setor:', e);
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-red-500 py-8">Erro ao carregar solicitações do setor.</td></tr>';
  }
}

function _linhaTabelaSolicitacaoSetor(s) {
  // PEDIDO DO USUÁRIO ("ajuste... responsável do setor para responsivas"):
  // sem "overflow-wrap:break-word" + max-width, um e-mail (sem espaço
  // nenhum pra quebrar linha) forçava essa coluna - e a tabela inteira -
  // bem mais larga que a tela no PC, empurrando a coluna Ações pra fora da
  // área visível (mesma causa raiz corrigida em _linhaTabelaMinhasSolic,
  // logo abaixo).
  // CORREÇÃO (pedido do usuário, "em Solicitante (E-mail), mude o nome pra
  // Solicitante e apresente o nome"): mostra nome_ext quando cadastrado,
  // só cai pro e-mail cru quando não tem nome (cabeçalho da coluna também
  // renomeado em index.html).
  return `
    <tr>
      <td style="max-width:170px; overflow-wrap:break-word;">${escHtml(s.nome_ext || s.email_solicitante || '')}</td>
      <td>${formatarDataBR(s.data_viagem)}</td>
      <td>${formatarHoraBR(s.hora_saida)} - ${formatarHoraBR(s.hora_retorno)}</td>
      <td style="max-width:200px; overflow-wrap:break-word;"><div>${escHtml(s.origem)}${htmlVerMapa(s.origem_mapa)}${htmlEnderecoPonto(s.origem, s.origem_mapa)}</div><div class="text-slate-400">→</div><div>${escHtml(s.destino)}${htmlVerMapa(s.destino_mapa)}${htmlEnderecoPonto(s.destino, s.destino_mapa)}</div></td>
      <td><span class="badge ${classeStatus(s.status)}">${escHtml(s.status)}</span></td>
      <td>${infoCondutorParaSolicitante(s).join('<br>')}</td>
      <td style="max-width:150px">
        <!-- PEDIDO DO USUÁRIO ("alinhe os botões"): largura fixa (140px)
             com os botões em flex-1, em vez de deixar cada linha com uma
             largura de bloco diferente dependendo de quantos botões ela
             tem - mesmo esboço em HTML aprovado pelo usuário antes desta
             implementação. -->
        <div class="flex gap-1" style="width:140px">
          ${podeEditarSolicitacao(s) ? `<button class="btn-azul-claro text-xs py-1.5 px-2.5 flex-1" onclick="abrirEdicaoSolicitacao('${s.id}', { origem: cacheSolicitacoesSetor, recarregar: carregarSolicitacoesSetor })">Editar</button>` : ''}
          ${podeCancelarSolicitacao(s) ? `<button class="btn-danger text-xs py-1.5 px-2.5 flex-1" onclick="cancelarSolicitacao('${s.id}', { origem: cacheSolicitacoesSetor, recarregar: carregarSolicitacoesSetor })">Cancelar</button>` : ''}
        </div>
      </td>
    </tr>
  `;
}

// CORREÇÃO (pedido do usuário, "ajustar as corridas cronologicamente como
// em minhas solicitações"): antes ordenava tudo numa lista só (crescente),
// misturando passadas e futuras sem nenhum critério de agrupamento - agora
// usa o MESMO agrupamento de renderizarMinhasSolicitacoes() (hoje > futuras
// > passadas, com separador antes de "Agendas passadas" e as passadas mais
// recentes primeiro).
function renderizarSolicitacoesSetor() {
  const tbody = document.getElementById('tb-solicitacoes-setor');
  if (!tbody) return;
  if (!cacheSolicitacoesSetor.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center text-slate-500 py-8">Nenhuma solicitação no setor</td></tr>';
    return;
  }
  const ordenados = _ordenarCronologicamenteMinhasSolic(cacheSolicitacoesSetor);
  const { hoje, futuras, passadas } = _agruparMinhasSolicPorPeriodo(ordenados);

  const separadorTabela = `<tr><td colspan="7" class="py-2"><hr class="border-slate-200"><p class="text-[11px] text-slate-400 mt-1">Agendas passadas</p></td></tr>`;

  tbody.innerHTML =
    hoje.map(_linhaTabelaSolicitacaoSetor).join('') +
    futuras.map(_linhaTabelaSolicitacaoSetor).join('') +
    (passadas.length ? separadorTabela + passadas.map(_linhaTabelaSolicitacaoSetor).join('') : '');
}

// Mostra nome/código/telefone do condutor em vez do e-mail cru (equivalente
// ao "condutorIdaCodigo" do sistema antigo em Apps Script).
// CORREÇÃO (regra de negócio pedida pelo usuário): mesmo que um condutor
// já esteja atribuído no banco (condutor_ida preenchido), o solicitante só
// deve ver o nome/telefone dele quando o gestor CONFIRMAR de fato a
// solicitação (status "Confirmada") - enquanto está só "Em Análise" (ou
// qualquer outro status), mostrar um texto neutro em vez de vazar a
// atribuição ainda não confirmada.
// CORREÇÃO (pedido do usuário: "apresentar nome e telefone do motorista de
// ida e de volta - se for o mesmo fica 'Ida e Volta: Nome'"): antes só
// mostrava o condutor da IDA (descreverCondutor(s.condutor_ida)), nunca o da
// VOLTA - agora devolve uma LINHA por motorista escalado (mesmo padrão já
// usado em Viagens do Dia/Agenda Geral do Condutor), com nome+telefone via
// descreverCondutor(), e junta numa linha só quando é o mesmo motorista nas
// duas pernas.
function infoCondutorParaSolicitante(s) {
  // PEDIDO DO USUÁRIO ("Ocupado - apresentar no card da solicitação no
  // perfil do solicitante"): antes, status "Ocupado" caía no mesmo texto
  // genérico de "Aguardando confirmação do gestor" (enganoso - Ocupado
  // significa que NÃO tem veículo disponível, não que ainda está em
  // análise). O badge de status já mostra "Ocupado" acima deste texto.
  if (s.status === 'Ocupado') return ['Sem veículo disponível'];
  if (s.status !== 'Confirmada') return ['Aguardando confirmação do gestor'];

  const emailIda = s.condutor_ida || '';
  const emailVolta = s.condutor_volta || '';
  if (!emailIda && !emailVolta) return ['Condutor ainda não atribuído'];
  if (emailIda && emailVolta && emailIda === emailVolta) {
    return [`${papelIdaVoltaHtml('Ida e Volta')}: ${escHtml(descreverCondutor(emailIda))}`];
  }
  const linhas = [];
  if (emailIda) linhas.push(`${IDA_DESTAQUE}: ${escHtml(descreverCondutor(emailIda))}`);
  if (emailVolta) linhas.push(`${VOLTA_DESTAQUE}: ${escHtml(descreverCondutor(emailVolta))}`);
  return linhas;
}

// PEDIDO DO USUÁRIO: se o solicitante editar a própria solicitação (dentro
// do prazo de 24h - ver podeEditarSolicitacao), mostrar "Editado" em laranja
// perto do status. Só faz sentido enquanto a solicitação ainda não foi
// decidida (Pendente/Em Análise) - depois de Confirmada/Cancelada/etc. o
// status final já fala por si.
function _mostraBadgeEditado(s) {
  return !!s.editado_pelo_solicitante && (s.status === 'Pendente' || s.status === 'Em Análise' || !s.status);
}

function descreverCondutor(email) {
  if (!email) return 'Condutor ainda não atribuído';
  const c = condutorPorEmail(cacheCondutoresParaExibicao, email);
  if (!c) return email;
  let texto = c.nome;
  if (c.capacidade) texto += ` (${c.capacidade})`;
  if (c.telefone) texto += ` · ${c.telefone}`;
  return texto;
}

// Filtros completos (igual ao esboço de referência): Data da Solicitação,
// Data da Viagem, Horário de Saída, Origem/Destino (busca livre), Status e
// Condutor (busca livre pelo nome já traduzido por descreverCondutor, não
// pelo e-mail cru). Antes só existia o filtro de Status.
// PEDIDO DO USUÁRIO: "não pedi filtro para status nem para condutor nesse
// perfil [Solicitante] - era para o perfil motorista - retirar do perfil
// solicitante". Os filtros de Status/Condutor saíram (o motorista já tem
// filtro de motorista/origem/destino próprio na Agenda Geral - ver
// pages/agenda-condutor.js) - aqui ficaram só Data Solic./Data Viagem/
// Origem-Destino.
function aplicarFiltroMinhasSolicitacoes() {
  const dataSolic = document.getElementById('filtro-minhas-solic-data-solic')?.value;
  const dataViagem = document.getElementById('filtro-minhas-solic-data-viagem')?.value;
  const trajeto = (document.getElementById('filtro-minhas-solic-trajeto')?.value || '').trim().toLowerCase();

  let filtradas = cacheMinhasSolicitacoes;
  if (dataSolic) filtradas = filtradas.filter(s => (s.data_solicitacao || '').slice(0, 10) === dataSolic);
  if (dataViagem) filtradas = filtradas.filter(s => s.data_viagem === dataViagem);
  if (trajeto) filtradas = filtradas.filter(s => `${s.origem || ''} ${s.destino || ''}`.toLowerCase().includes(trajeto));

  // "Ocultar solicitações passadas" (PC e app)
  const chk = document.getElementById('chk-ocultar-passadas');
  if (chk && chk.checked) {
    const d = new Date();
    const hojeLocal = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    filtradas = filtradas.filter(s => (s.data_viagem || '') >= hojeLocal);
  }

  renderizarMinhasSolicitacoes(filtradas);
}

function limparFiltrosMinhasSolicitacoes() {
  const chk = document.getElementById('chk-ocultar-passadas');
  if (chk) chk.checked = false;
  document.getElementById('filtro-minhas-solic-data-solic').value = '';
  document.getElementById('filtro-minhas-solic-data-viagem').value = '';
  document.getElementById('filtro-minhas-solic-trajeto').value = '';
  aplicarFiltroMinhasSolicitacoes();
}

// PEDIDO DO USUÁRIO ("colocar um botão HOJE para filtro de data"): atalho
// que preenche o filtro de Data Viagem com a data de hoje, sem precisar
// abrir o calendário.
function filtrarMinhasSolicitacoesHoje() {
  const hojeISO = dataLocalISO();
  const campo = document.getElementById('filtro-minhas-solic-data-viagem');
  if (campo) campo.value = hojeISO;
  aplicarFiltroMinhasSolicitacoes();
}

// PEDIDO DO USUÁRIO ("cards ordenados cronologicamente por data e depois
// por horário de saída"): usado tanto no agrupamento hoje/futuras/passadas
// abaixo quanto como critério de ordenação dentro de cada grupo.
function _ordenarCronologicamenteMinhasSolic(dados) {
  return [...dados].sort((a, b) => {
    const dataA = a.data_viagem || '';
    const dataB = b.data_viagem || '';
    if (dataA !== dataB) return dataA < dataB ? -1 : 1;
    const horaA = a.hora_saida || '';
    const horaB = b.hora_saida || '';
    return horaA < horaB ? -1 : horaA > horaB ? 1 : 0;
  });
}

// PEDIDO DO USUÁRIO ("apresentar as agendas do dia, seguido pelas futuras e
// por último as já passadas, com um separador antes do passado"): divide a
// lista (já ordenada cronologicamente) em 3 grupos, na ordem hoje > futuras
// > passadas.
// PEDIDO DO USUÁRIO ("agendas passadas, ordenar da mais recente para a mais
// antiga"): só o grupo de PASSADAS inverte (mais recente primeiro) - hoje e
// futuras continuam na ordem cronológica normal (mais cedo/mais próxima
// primeiro).
function _agruparMinhasSolicPorPeriodo(dadosOrdenados) {
  const hojeISO = dataLocalISO();
  const hoje = [];
  const futuras = [];
  const passadas = [];
  dadosOrdenados.forEach(s => {
    const data = s.data_viagem || '';
    if (data === hojeISO) hoje.push(s);
    else if (data > hojeISO) futuras.push(s);
    else passadas.push(s);
  });
  passadas.reverse();
  return { hoje, futuras, passadas };
}

function _linhaTabelaMinhasSolic(s) {
  // CORREÇÃO (pedido do usuário, "retirar essa mensagem em ações, de
  // agendas passadas"): a tabela (desktop) não mostra mais o motivo de "não
  // é possível editar" embaixo dos botões - o card mobile (_cardMinhasSolic,
  // logo abaixo) continua mostrando, não fez parte deste pedido.
  return `
    <tr>
      <td>${formatarDataHoraBR(s.data_solicitacao)}</td>
      <td>${formatarDataBR(s.data_viagem)}</td>
      <td>${formatarHoraBR(s.hora_saida)} - ${formatarHoraBR(s.hora_retorno)}</td>
      <td style="max-width:200px; overflow-wrap:break-word;"><div>${escHtml(s.origem)}${htmlVerMapa(s.origem_mapa)}${htmlEnderecoPonto(s.origem, s.origem_mapa)}</div><div class="text-slate-400">→</div><div>${escHtml(s.destino)}${htmlVerMapa(s.destino_mapa)}${htmlEnderecoPonto(s.destino, s.destino_mapa)}</div></td>
      <td style="max-width:200px; overflow-wrap:break-word;">${escHtml(s.justificativa || '')}</td>
      <td><span class="badge ${classeStatus(s.status)}">${escHtml(s.status)}</span> ${s.tipo_viagem === 'Motoboy' ? '<span class="badge badge-motoboy">🏍️ Motoboy</span>' : ''} ${_mostraBadgeEditado(s) ? '<span class="badge badge-editado">Editado</span>' : ''}</td>
      <td style="max-width:170px; overflow-wrap:break-word;">${infoCondutorParaSolicitante(s).join('<br>')}</td>
      <td style="max-width:150px;">
        <!-- PEDIDO DO USUÁRIO ("alinhe os botões"): largura fixa (140px)
             com os botões em flex-1, em vez de deixar cada linha com uma
             largura de bloco diferente dependendo de quantos botões ela
             tem - mesmo esboço em HTML aprovado pelo usuário antes desta
             implementação. -->
        <div class="flex gap-1" style="width:140px">
          ${podeEditarSolicitacao(s) ? `<button class="btn-azul-claro text-xs py-1.5 px-2.5 flex-1" onclick="abrirEdicaoSolicitacao('${s.id}')">Editar</button>` : ''}
          ${podeCancelarSolicitacao(s) ? `<button class="btn-danger text-xs py-1.5 px-2.5 flex-1" onclick="cancelarSolicitacao('${s.id}')">Cancelar</button>` : ''}
        </div>
        ${typeof kmaHtmlSolicitante === 'function' ? kmaHtmlSolicitante(s) : ''}
      </td>
    </tr>
  `;
}

function _cardMinhasSolic(s) {
  // PEDIDO DO USUÁRIO ("informar ao usuário qualquer dessas situações"):
  // mesmo motivo de _linhaTabelaMinhasSolic, aqui pro card mobile.
  const motivoEdicao = (s.status !== 'Cancelada' && s.status !== 'Desprezado') ? _motivoNaoEditavel(s) : null;
  // PEDIDO DO USUÁRIO ("no app do solicitante, deverá ser exibido como
  // qualquer solicitação, mas deve exibir um layout diferente - exibir
  // MOTOBOY em destaque, imagem de moto em cor diferente"): mesmo card de
  // sempre (trip-card), só com uma variação visual quando o Tipo for
  // Motoboy - faixa/fundo laranja (ver .trip-card-motoboy no <style>),
  // badge "🏍️ MOTOBOY" em destaque no topo, e a linha de "passageiros"
  // vira "documentos" (mesmo campo qtd_pessoas por baixo dos panos).
  const ehMotoboy = s.tipo_viagem === 'Motoboy';
  return `
      <div class="trip-card ${ehMotoboy ? 'trip-card-motoboy' : classeCorBordaViagem(s.status)}">
        <div class="flex items-start justify-between gap-2">
          <div>
            <p class="trip-time">${formatarHoraBR(s.hora_saida)}${s.hora_retorno ? ` <span class="text-slate-300">–</span> ${formatarHoraBR(s.hora_retorno)}` : ''}</p>
            <p class="text-sm font-medium text-slate-600 mt-0.5">${formatarDataBR(s.data_viagem)}</p>
          </div>
          <span class="badge ${classeStatus(s.status)} shrink-0">${escHtml(s.status)}</span>
        </div>
        ${ehMotoboy ? '<span class="badge-motoboy-destaque mt-2 inline-block">🏍️ MOTOBOY</span>' : ''}
        ${_mostraBadgeEditado(s) ? '<span class="badge badge-editado mt-1 inline-block">Editado</span>' : ''}
        <div class="trip-route">
          <div class="trip-route-point origem">
            <span class="trip-route-label">Origem</span>${escHtml(s.origem || '—')}${htmlVerMapa(s.origem_mapa)}${htmlEnderecoPonto(s.origem, s.origem_mapa)}
          </div>
          <div class="trip-route-point destino">
            <span class="trip-route-label">Destino</span>${escHtml(s.destino || '—')}${htmlVerMapa(s.destino_mapa)}${htmlEnderecoPonto(s.destino, s.destino_mapa)}
          </div>
        </div>
        ${s.justificativa ? `<div class="trip-meta-row"><span class="italic">${escHtml(s.justificativa)}</span></div>` : ''}
        ${infoCondutorParaSolicitante(s).map(linha => `<div class="trip-meta-row">${IconesViagem.carro}<span>${linha}</span></div>`).join('')}
        ${ehMotoboy
          ? `<div class="trip-meta-row"><span class="icone-moto-motoboy" aria-hidden="true">🏍️</span><span>${s.qtd_pessoas || 1} documento${(s.qtd_pessoas || 1) === 1 ? '' : 's'}</span></div>`
          : `<div class="trip-meta-row">${IconesViagem.passageiros}<span>${s.qtd_pessoas || 1} passageiro${(s.qtd_pessoas || 1) === 1 ? '' : 's'}</span></div>`}
        ${s.status === 'Cancelada' ? `<div class="trip-meta-row text-slate-500"><span>Cancelada pela gestão</span></div>` : ''}
        ${(podeEditarSolicitacao(s) || podeCancelarSolicitacao(s)) ? `
        <div class="flex gap-2 mt-3">
          ${podeEditarSolicitacao(s) ? `<button class="btn-azul-claro text-xs py-2 flex-1" onclick="abrirEdicaoSolicitacao('${s.id}')">Editar</button>` : ''}
          ${podeCancelarSolicitacao(s) ? `<button class="btn-danger text-xs py-2 flex-1" onclick="cancelarSolicitacao('${s.id}')">Cancelar</button>` : ''}
        </div>` : ''}
        ${motivoEdicao ? `<div class="trip-meta-row text-slate-400"><span class="italic text-xs">${motivoEdicao}</span></div>` : ''}
        ${typeof kmaHtmlSolicitante === 'function' ? kmaHtmlSolicitante(s) : ''}
      </div>
  `;
}

function renderizarMinhasSolicitacoes(dados) {
  const tbody = document.getElementById('tb-minhas-solicitacoes');
  const cards = document.getElementById('cards-minhas-solicitacoes');

  if (!dados.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-slate-500 py-8">Nenhuma solicitação</td></tr>';
    if (cards) cards.innerHTML = '<div class="text-center text-slate-500 py-8 text-sm">Nenhuma solicitação encontrada.</div>';
    return;
  }

  // PEDIDO DO USUÁRIO: ordena cronologicamente (data da viagem, depois hora
  // de saída) e agrupa hoje > futuras > passadas, com separador antes do
  // grupo de passadas.
  const ordenados = _ordenarCronologicamenteMinhasSolic(dados);
  const { hoje, futuras, passadas } = _agruparMinhasSolicPorPeriodo(ordenados);
  const emOrdem = [...hoje, ...futuras, ...passadas];

  const separadorTabela = `<tr><td colspan="8" class="py-2"><hr class="border-slate-200"><p class="text-[11px] text-slate-400 mt-1">Agendas passadas</p></td></tr>`;
  const separadorCard = `<div class="col-span-full my-2"><hr class="border-slate-200"><p class="text-[11px] text-slate-400 mt-1">Agendas passadas</p></div>`;

  tbody.innerHTML =
    hoje.map(_linhaTabelaMinhasSolic).join('') +
    futuras.map(_linhaTabelaMinhasSolic).join('') +
    (passadas.length ? separadorTabela + passadas.map(_linhaTabelaMinhasSolic).join('') : '');

  if (cards) {
    cards.innerHTML =
      hoje.map(_cardMinhasSolic).join('') +
      futuras.map(_cardMinhasSolic).join('') +
      (passadas.length ? separadorCard + passadas.map(_cardMinhasSolic).join('') : '');
  }
}

// PEDIDO DO USUÁRIO ("colocar os botões de CANCELAR agenda - até 30 minutos
// antes da viagem"): antes só liberava Cancelar pra Pendente/Em Análise -
// agora vale pra qualquer solicitação ainda "viva" (mesmo Confirmada/
// Ocupada), só pela regra de tempo. Já decidida negativamente (Cancelada
// pelo gestor, ou já Desprezada por um cancelamento anterior) não cancela de
// novo. Sem data/hora de saída definidas, libera o cancelamento (não há
// como calcular o prazo).
function podeCancelarSolicitacao(s) {
  if (s.status === 'Cancelada' || s.status === 'Desprezado') return false;
  if (!s.data_viagem || !s.hora_saida) return true;

  const dataHoraSaida = new Date(`${s.data_viagem}T${s.hora_saida.substring(0, 5)}:00`);
  if (isNaN(dataHoraSaida.getTime())) return true;

  const TRINTA_MINUTOS_MS = 30 * 60 * 1000;
  return (dataHoraSaida.getTime() - Date.now()) > TRINTA_MINUTOS_MS;
}

// PEDIDO DO USUÁRIO ("botão EDITAR - até 12h da viagem, SE NÃO houver
// motorista atribuído. Se tem motorista atribuído (salvo), mesmo que não
// confirmado, NÃO consegue alterar - informar ao usuário qualquer dessas
// situações"): substitui a regra antiga (só Pendente/Em Análise + 24h) por
// duas condições novas, nesta ordem de prioridade:
//   1) condutor_ida OU condutor_volta já preenchido no banco (SALVO, mesmo
//      que a solicitação ainda não esteja "Confirmada") -> NUNCA edita,
//      não importa quanto tempo falte.
//   2) sem motorista nenhum atribuído -> edita até faltar 12h pro horário
//      de saída (ex.: viagem 25/09 8h -> editável até 24/09 20h).
// Retorna o MOTIVO (string) de por que não pode editar, ou null se pode -
// usado tanto pra decidir se mostra o botão "Editar" quanto pra avisar o
// usuário (nos cards/tabela e nas mensagens de erro), como pedido.
function _motivoNaoEditavel(s) {
  if (s.condutor_ida || s.condutor_volta) {
    return 'Já há motorista atribuído a esta viagem - não é possível editar.';
  }
  if (s.data_viagem && s.hora_saida) {
    const dataHoraSaida = new Date(`${s.data_viagem}T${s.hora_saida.substring(0, 5)}:00`);
    if (!isNaN(dataHoraSaida.getTime())) {
      const DOZE_HORAS_MS = 12 * 60 * 60 * 1000;
      if ((dataHoraSaida.getTime() - Date.now()) <= DOZE_HORAS_MS) {
        return 'Faltam menos de 12h para o horário de saída - não é mais possível editar.';
      }
    }
  }
  return null;
}

// O admin não usa isso: ele já pode alterar qualquer solicitação, a
// qualquer momento, por Gerenciar Solicitações.
function podeEditarSolicitacao(s) {
  if (s.status === 'Cancelada' || s.status === 'Desprezado') return false;
  return _motivoNaoEditavel(s) === null;
}

// Preenche um <select> de local (mesma função da tela Nova Solicitação,
// pra usar exatamente a mesma listagem/regra) e já deixa pré-selecionado o
// valor atual da solicitação - se esse valor não estiver na lista de
// locais cadastrados (foi digitado como "Outro" na época), cai em "Outro"
// e mostra a caixa de texto livre já preenchida com o texto original, em
// vez de simplesmente não selecionar nada.
function _prepararSelectLocalEdicao(selectEl, valorAtual, idBoxOutro, idInputOutro) {
  if (!selectEl) return;
  preencherDropdownLocais(selectEl);
  const existeNaLista = Array.from(selectEl.options).some(o => o.value === valorAtual);
  if (valorAtual && existeNaLista) {
    selectEl.value = valorAtual;
  } else if (valorAtual) {
    selectEl.value = 'Outro';
    document.getElementById(idBoxOutro)?.classList.remove('hidden');
    const inputOutro = document.getElementById(idInputOutro);
    if (inputOutro) inputOutro.value = valorAtual;
  }
}

// PEDIDO DO USUÁRIO ("responsável pelo setor... edita as solicitações de
// todo o setor"): "opcoes.origem"/"opcoes.recarregar" deixam esta mesma
// função (e suas regras de prazo/motorista, iguais pras duas telas) servir
// tanto "Minhas Solicitações" (padrão, sem precisar passar nada) quanto o
// card "Solicitações do Setor" (passando o cache e o recarregamento
// daquele card) - sem duplicar o modal inteiro.
async function abrirEdicaoSolicitacao(id, opcoes) {
  opcoes = opcoes || {};
  const origem = opcoes.origem || cacheMinhasSolicitacoes;
  const recarregar = opcoes.recarregar || carregarMinhasSolicitacoes;

  const s = origem.find(x => String(x.id) === String(id));
  if (!s) return;
  if (!podeEditarSolicitacao(s)) {
    // PEDIDO DO USUÁRIO ("informar ao usuário qualquer dessas situações"):
    // usa o motivo específico (motorista atribuído OU prazo de 12h) em vez
    // de uma mensagem genérica.
    Components.Toast.error(_motivoNaoEditavel(s) || 'Não é mais possível editar: esta solicitação já foi decidida.');
    recarregar();
    return;
  }

  // CORREÇÃO (pedido do usuário: "origem e destino -> dropdown com as
  // mesmas regras de nova solicitação"): antes eram campos de texto livre
  // (o solicitante podia digitar qualquer coisa, sem nenhuma relação com
  // os locais já cadastrados) - agora usam o mesmo dropdown + "Outro
  // local" da tela Nova Solicitação (preencherDropdownLocais/
  // alternarCampoOutroLocal, ambos em app.js/nova-solicitacao.js).
  if (!cacheLocais || !cacheLocais.length) {
    try { cacheLocais = await listarLocais(); } catch (e) { /* dropdown fica só com "Outro local" */ }
  }

  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const conteudo = `
    <form id="form-editar-solicitacao" class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="block text-xs font-medium text-slate-700 mb-1">Hora de Saída</label>
          <input type="time" id="edit-hora-saida" class="input-field" value="${esc((s.hora_saida || '').substring(0, 5))}">
        </div>
        <div>
          <label class="block text-xs font-medium text-slate-700 mb-1">Hora de Retorno</label>
          <input type="time" id="edit-hora-retorno" class="input-field" value="${esc((s.hora_retorno || '').substring(0, 5))}">
        </div>
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-700 mb-1">Origem</label>
        <select id="edit-origem" class="input-field" onchange="alternarCampoOutroLocal('edit-origem', 'edit-box-outro-origem')">
          <option value="">Selecione...</option>
        </select>
        <div id="edit-box-outro-origem" class="hidden mt-2">
          <input type="text" id="edit-origem-outro" class="input-field" placeholder="Informe a origem">
          <label for="edit-origem-endereco" class="block text-xs font-medium text-slate-700 mt-2 mb-1">Endereço <span class="text-slate-400 font-normal">(opcional)</span></label>
          <input type="text" id="edit-origem-endereco" class="input-field" maxlength="200" placeholder="Rua, número, bairro" value="${esc(s.origem_endereco_outro || '')}">
          <div class="priv-aviso">Use endereço residencial só quando a viagem exigir.</div>
        </div>
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-700 mb-1">Destino</label>
        <select id="edit-destino" class="input-field" onchange="alternarCampoOutroLocal('edit-destino', 'edit-box-outro-destino')">
          <option value="">Selecione...</option>
        </select>
        <div id="edit-box-outro-destino" class="hidden mt-2">
          <input type="text" id="edit-destino-outro" class="input-field" placeholder="Informe o destino">
          <label for="edit-destino-endereco" class="block text-xs font-medium text-slate-700 mt-2 mb-1">Endereço <span class="text-slate-400 font-normal">(opcional)</span></label>
          <input type="text" id="edit-destino-endereco" class="input-field" maxlength="200" placeholder="Rua, número, bairro" value="${esc(s.destino_endereco_outro || '')}">
          <div class="priv-aviso">Use endereço residencial só quando a viagem exigir.</div>
        </div>
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-700 mb-1">Nº Passageiros</label>
        <input type="number" min="1" id="edit-qtd" class="input-field" value="${esc(s.qtd_pessoas || 1)}">
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-700 mb-1">Justificativa</label>
        <textarea id="edit-justificativa" rows="3" class="input-field">${esc(s.justificativa)}</textarea>
      </div>
      <p class="text-xs text-slate-500">Edição disponível só até 12h antes do horário de saída, e somente enquanto nenhum motorista tiver sido atribuído.</p>
    </form>
  `;

  const overlay = Components.Modal.show(conteudo, {
    title: 'Editar Solicitação',
    footer: `
      <button type="button" id="btn-cancelar-edicao-solic" class="btn-outline text-sm py-2 px-4">Cancelar</button>
      <button type="button" id="btn-salvar-edicao-solic" class="btn-primary text-sm py-2 px-4">Salvar</button>
    `
  });

  _prepararSelectLocalEdicao(overlay.querySelector('#edit-origem'), s.origem, 'edit-box-outro-origem', 'edit-origem-outro');
  _prepararSelectLocalEdicao(overlay.querySelector('#edit-destino'), s.destino, 'edit-box-outro-destino', 'edit-destino-outro');

  overlay.querySelector('#btn-cancelar-edicao-solic')?.addEventListener('click', () => overlay.remove());

  overlay.querySelector('#btn-salvar-edicao-solic')?.addEventListener('click', async () => {
    // Reconfere o prazo/motorista na hora de salvar (o modal pode ter
    // ficado aberto um tempo, ou o gestor pode ter atribuído um motorista
    // nesse meio tempo) - mesma cautela do cancelamento.
    if (!podeEditarSolicitacao(s)) {
      Components.Toast.error(_motivoNaoEditavel(s) || 'Não é mais possível editar.');
      overlay.remove();
      recarregar();
      return;
    }

    const horaSaida = overlay.querySelector('#edit-hora-saida').value;
    const horaRetorno = overlay.querySelector('#edit-hora-retorno').value;
    const selOrigem = overlay.querySelector('#edit-origem').value;
    const origem = selOrigem === 'Outro' ? (overlay.querySelector('#edit-origem-outro').value || '').trim() : selOrigem;
    const selDestino = overlay.querySelector('#edit-destino').value;
    const destino = selDestino === 'Outro' ? (overlay.querySelector('#edit-destino-outro').value || '').trim() : selDestino;
    const endOrigem = selOrigem === 'Outro' ? (overlay.querySelector('#edit-origem-endereco').value || '').trim().slice(0, 200) : '';
    const endDestino = selDestino === 'Outro' ? (overlay.querySelector('#edit-destino-endereco').value || '').trim().slice(0, 200) : '';
    const qtd = parseInt(overlay.querySelector('#edit-qtd').value, 10) || 1;
    const justificativa = overlay.querySelector('#edit-justificativa').value.trim();

    if (!horaSaida || !origem || !destino || !justificativa) {
      Components.Toast.error('Preencha hora de saída, origem, destino e justificativa.');
      return;
    }

    try {
      // PEDIDO DO USUÁRIO: marca a solicitação como editada pelo próprio
      // solicitante (mostra badge "Editado" em laranja - ver
      // _mostraBadgeEditado/renderizarMinhasSolicitacoes acima) - depende da
      // coluna "editado_pelo_solicitante" existir em "solicitacoes" (ver
      // supabase_add_editado_solicitante.sql, entregue junto).
      await atualizarSolicitacao(id, {
        hora_saida: horaSaida,
        hora_retorno: horaRetorno || null,
        origem,
        destino,
        origem_endereco_outro: endOrigem || null,
        destino_endereco_outro: endDestino || null,
        qtd_pessoas: qtd,
        justificativa,
        editado_pelo_solicitante: true
      });
      Components.Toast.success('Solicitação atualizada.');
      overlay.remove();
      recarregar();
    } catch (e) {
      console.error('Erro ao editar solicitação:', e);
      Components.Toast.error('Não foi possível salvar as alterações.');
    }
  });
}

// Cancelamento pelo próprio solicitante usa o status "Desprezado" - distinto
// de "Cancelada" (que é reservado para quando o GESTOR cancela a corrida).
// Também avisa todos os gestores pelo sino, como o sistema antigo fazia por
// e-mail (notificarTodosGestores).
// "opcoes.origem"/"opcoes.recarregar": mesmo motivo de abrirEdicaoSolicitacao
// acima - permite ao Responsável pelo Setor cancelar a solicitação de um
// COLEGA (não só a própria) a partir do card "Solicitações do Setor",
// reaproveitando a mesma regra dos 30 minutos e o mesmo aviso aos gestores.
async function cancelarSolicitacao(id, opcoes) {
  opcoes = opcoes || {};
  const origem = opcoes.origem || cacheMinhasSolicitacoes;
  const recarregar = opcoes.recarregar || carregarMinhasSolicitacoes;

  if (!confirm('Cancelar esta solicitação?')) return;

  const solicitacao = origem.find(s => String(s.id) === String(id));
  if (solicitacao && !podeCancelarSolicitacao(solicitacao)) {
    return Components.Toast.error('Não é mais possível cancelar: faltam menos de 30 minutos para a saída.');
  }

  try {
    await atualizarSolicitacao(id, { status: 'Desprezado' });
    Components.Toast.success('Solicitação cancelada');
    // E-mail "Viagem Cancelada" (ADM Escolar / Ass-Psico registradas pelo admin).
    enviarEmailSolicitacao(id, 'cancelada');

    if (solicitacao) {
      const trecho = `${solicitacao.origem} → ${solicitacao.destino}`;
      const quando = `${formatarDataBR(solicitacao.data_viagem)} às ${formatarHoraBR(solicitacao.hora_saida)}`;
      notificarTodosGestores(
        `${usuarioAtual.nome} cancelou a solicitação de ${quando} (${trecho}).`,
        'cancelamento_solicitante'
      ).catch(e => console.warn('Erro ao notificar gestores:', e));

      // PEDIDO DO USUÁRIO ("notificar o responsável quando alguém do setor
      // cria ou cancela uma solicitação"): além dos gestores, avisa também
      // o responsável pelo setor desta solicitação, se houver um definido.
      if (solicitacao.unidade && solicitacao.setor) {
        notificarResponsavelSetor(
          solicitacao.unidade,
          solicitacao.setor,
          `${usuarioAtual.nome} cancelou a solicitação de ${quando} (${trecho}).`,
          'cancelamento_solicitante'
        ).catch(e => console.warn('Erro ao notificar responsável do setor:', e));
      }
    }

    recarregar();
  } catch (e) {
    Components.Toast.error('Erro ao cancelar');
  }
}

function exportarMinhasSolicitacoesXlsxUI() {
  if (typeof XLSX === 'undefined') {
    Components.Toast.error('Biblioteca de exportação não carregada');
    return;
  }
  if (!cacheMinhasSolicitacoes.length) {
    Components.Toast.warning('Não há solicitações para exportar');
    return;
  }

  const linhas = cacheMinhasSolicitacoes.map(s => ({
    'ID': s.id,
    'Solicitado em': formatarDataHoraBR(s.data_solicitacao),
    'Data da Viagem': formatarDataBR(s.data_viagem),
    'Saída': formatarHoraBR(s.hora_saida),
    'Retorno': formatarHoraBR(s.hora_retorno),
    'Origem': s.origem,
    'Destino': s.destino,
    'Justificativa': s.justificativa,
    'Status': s.status,
    'Condutor': s.condutor_ida ? descreverCondutor(s.condutor_ida) : ''
  }));

  const planilha = XLSX.utils.json_to_sheet(linhas);
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, 'Minhas Solicitações');
  XLSX.writeFile(livro, 'MarkCarro_MinhasSolicitacoes.xlsx');
}

window.carregarMinhasSolicitacoes = carregarMinhasSolicitacoes;
window.aplicarFiltroMinhasSolicitacoes = aplicarFiltroMinhasSolicitacoes;
window.limparFiltrosMinhasSolicitacoes = limparFiltrosMinhasSolicitacoes;
window.filtrarMinhasSolicitacoesHoje = filtrarMinhasSolicitacoesHoje;
window.cancelarSolicitacao = cancelarSolicitacao;
window.abrirEdicaoSolicitacao = abrirEdicaoSolicitacao;
window.exportarMinhasSolicitacoesXlsxUI = exportarMinhasSolicitacoesXlsxUI;
window.verificarResponsavelSetor = verificarResponsavelSetor;
window.carregarSolicitacoesSetor = carregarSolicitacoesSetor;
