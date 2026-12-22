// ============================================================
// MARKCARRO - Admin: Privacidade (pedidos dos titulares, guarda de dados, encarregado, registro de operações)
// ============================================================
// Pedidos: admin e co-admin da secretaria. Guarda de dados e dados do encarregado: só superadmin.
// Todo texto do banco passa por escHtml; botões usam data-privadm com índice.
// ============================================================

const _privadm = { aba: 'pedidos', filtro: 'aberto' };
let _privadmReg = [];

const _privadmRef = (o) => { _privadmReg.push(o); return _privadmReg.length - 1; };
const _privadmMsg = (e) => (e && (e.message || e.error_description)) || 'Não foi possível concluir. Tente de novo.';
const _privadmSuper = () => !!(typeof usuarioAtual !== 'undefined' && usuarioAtual && usuarioAtual.superadmin);
const _privadmDia = (d) => (d ? formatarDataBR(String(d).slice(0, 10)) : '');
const _privadmTipo = { acesso: 'Acesso aos dados', correcao: 'Correção', exclusao: 'Exclusão de conta', outro: 'Outro pedido' };

function abrirPrivacidadeAdmin(aba) {
  _privadm.aba = typeof aba === 'string' ? aba : 'pedidos';
  esconderTodasTelas();
  document.getElementById('tela-privacidade-admin').classList.remove('hidden');
  marcarAbaAtiva('privacidade');
  carregarPrivacidadeAdmin();
}

async function privadmAtualizarBadge() {
  try {
    const n = Number(await _rpcEtapa3('contar_pedidos_titular_abertos')) || 0;
    ['badge-pedidos-titular', 'privadm-cont'].forEach(id => {
      const b = document.getElementById(id);
      if (b) { b.textContent = n ? String(n) : ''; b.classList.toggle('hidden', !n); }
    });
  } catch (e) { /* SQL 18 ainda não instalado */ }
}

async function carregarPrivacidadeAdmin(aba) {
  if (aba) _privadm.aba = aba;
  _privadmReg = [];
  const abas = [['pedidos', 'Pedidos']];
  if (_privadmSuper()) abas.push(['guarda', 'Guarda de dados'], ['politica', 'Encarregado e política']);
  abas.push(['registro', 'Registro de operações']);
  if (!abas.some(([k]) => k === _privadm.aba)) _privadm.aba = 'pedidos';
  const el = document.getElementById('privadm-abas');
  el.innerHTML = abas.map(([k, t]) => `<button type="button" role="tab" aria-selected="${k === _privadm.aba}" class="kma-pilula ${k === _privadm.aba ? 'kma-on' : ''}" data-privadm="aba" data-a="${k}">${t}${k === 'pedidos' ? ' <span id="privadm-cont" class="kma-contador hidden"></span>' : ''}</button>`).join('');
  privadmAtualizarBadge();
  const c = document.getElementById('privadm-conteudo');
  c.innerHTML = '<div class="kma-nota" style="text-align:center;padding:30px 0">Carregando...</div>';
  try {
    if (_privadm.aba === 'pedidos') await _privadmPedidos(c);
    else if (_privadm.aba === 'guarda') await _privadmGuarda(c);
    else if (_privadm.aba === 'politica') await _privadmPolitica(c);
    else _privadmRegistro(c);
  } catch (e) {
    console.error('Privacidade (admin):', e);
    c.innerHTML = `<p class="kma-nota" style="text-align:center;color:#b91c1c;padding:30px 0">${escHtml(_privadmMsg(e))}</p>`;
  }
}

const _privadmTiles = (arr) => `<div class="kma-tiles">${arr.map(([t, v, vm]) => `<div class="kma-tile"><small>${escHtml(t)}</small><b class="${vm ? 'kma-vm' : ''}">${escHtml(String(v))}</b></div>`).join('')}</div>`;
function _privadmTabela(colunas, linhas, vazio) {
  return `<div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px"><table class="kma-tab"><thead><tr>${colunas.map(h => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${linhas.length ? linhas.map(l => `<tr>${l.map(v => `<td>${v == null ? '' : v}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${colunas.length}" style="text-align:center;color:#64748b;padding:28px">${escHtml(vazio || 'Nada por aqui.')}</td></tr>`}</tbody></table></div>`;
}
const _privadmCab = (t, s) => `<div class="kma-cab"><div><h2>${escHtml(t)}</h2><p>${escHtml(s)}</p></div></div>`;

// ---------------------------------------------------------------- pedidos
async function _privadmPedidos(c) {
  const todos = (await _rpcEtapa3('listar_pedidos_titular', { p_status: null })) || [];
  const abertos = todos.filter(x => x.status === 'aberto');
  const agora = Date.now();
  const vencem = abertos.filter(x => new Date(x.prazo_em).getTime() - agora < 5 * 86400000).length;
  const lista = todos.filter(x => _privadm.filtro === 'todos' ? true : x.status === _privadm.filtro);
  const linhas = lista.map(x => {
    const i = _privadmRef({ x });
    const dias = Math.ceil((new Date(x.prazo_em).getTime() - agora) / 86400000);
    const sit = x.status === 'aberto'
      ? `<button type="button" class="kma-btn-sm" data-privadm="analisar" data-i="${i}">Analisar</button>`
      : `<span class="${x.status === 'atendido' ? 'kma-vd' : 'kma-vm'}">${x.status === 'atendido' ? (x.automatico ? 'Atendido, automático' : 'Atendido') : 'Recusado'}</span>`;
    return [escHtml(_privadmTipo[x.tipo] || x.tipo), escHtml(x.nome || x.email), escHtml(_privadmDia(x.criado_em)),
      x.status === 'aberto' ? `<span class="${dias <= 5 ? 'kma-lar' : ''}">${escHtml(_privadmDia(x.prazo_em))}${dias < 0 ? ' (vencido)' : ''}</span>` : '', sit];
  });
  c.innerHTML = _privadmCab('Pedidos dos titulares', 'Pedidos de acesso, correção e outras providências sobre dados pessoais. Prazo de resposta de 15 dias.')
    + `<div class="kma-filtros"><select aria-label="Situação" data-privadm-filtro="filtro">${[['aberto', 'Abertos'], ['atendido', 'Atendidos'], ['recusado', 'Recusados'], ['todos', 'Todos']].map(([v, t]) => `<option value="${v}" ${v === _privadm.filtro ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`
    + _privadmTiles([['Abertos', abertos.length, abertos.length > 0], ['Vencem em 5 dias', vencem, vencem > 0], ['Respondidos', todos.length - abertos.length]])
    + _privadmTabela(['Pedido', 'Titular', 'Enviado em', 'Prazo', ''], linhas, 'Nenhum pedido neste filtro.')
    + '<p class="kma-nota">Encerramentos de conta são atendidos na hora pelo sistema e aparecem aqui só para registro.</p>';
}

function _privadmAbrirAnalise(x) {
  const e = escHtml;
  _privFolha(`Pedido de ${x.nome || x.email}`, `${_privadmTipo[x.tipo] || x.tipo} · enviado em ${_privadmDia(x.criado_em)} · prazo ${_privadmDia(x.prazo_em)}`,
    `<div class="priv-linha"><span>E-mail</span><span>${e(x.email)}</span></div>
     <p class="kma-dica" style="margin-top:10px"><b>Pedido:</b> ${e(x.detalhe || '')}</p>
     ${x.tipo === 'correcao' ? '<div class="kma-info">Atender não altera o cadastro sozinho. Corrija o dado em Usuários e depois responda aqui.</div>' : ''}
     ${x.tipo === 'acesso' ? '<div class="kma-info">O titular consegue baixar os próprios dados em "Meus dados". Responda indicando isso ou envie as informações pedidas.</div>' : ''}
     <label class="kma-lab" for="privadm-resp">Resposta ao titular <span style="font-weight:400;color:#64748b">(obrigatória ao recusar)</span></label>
     <input id="privadm-resp" type="text" maxlength="500" class="input-field" style="min-height:48px" placeholder="Escreva a resposta">`,
    `<div class="kma-rodape-2"><button type="button" class="kma-btn kma-btn-o" data-privadm="recusar" data-id="${Number(x.id)}">Recusar</button><button type="button" class="kma-btn kma-btn-p" data-privadm="atender" data-id="${Number(x.id)}">Atender</button></div>`);
}

async function _privadmDecidir(id, atender) {
  const resp = (document.getElementById('privadm-resp')?.value || '').trim();
  if (!atender && resp.length < 3) return Components.Toast.error('Informe o motivo da recusa.');
  try {
    await _rpcEtapa3('decidir_pedido_titular', { p_id: Number(id), p_atendido: !!atender, p_resposta: resp });
    _privFechar();
    Components.Toast.success(atender ? 'Pedido atendido' : 'Pedido recusado');
    carregarPrivacidadeAdmin();
  } catch (e) { Components.Toast.error(_privadmMsg(e)); }
}

// ---------------------------------------------------------------- guarda de dados
async function _privadmGuarda(c) {
  const [g, info] = await Promise.all([_rpcEtapa3('guarda_dados_previa'), privInfo(true)]);
  const pz = g.prazos || {};
  const campo = (chave, rot, un) => `<label class="kma-lab" for="privadm-${chave}">${escHtml(rot)}</label>
    <div class="kma-campo"><input id="privadm-${chave}" data-chave="${chave}" type="number" min="1" max="3650" inputmode="numeric" value="${escHtml(String(info[chave] || ''))}" style="text-align:left"> <span style="color:#64748b;font-size:13px;white-space:nowrap">${un}</span></div>`;
  const ult = g.ultima_execucao;
  const total = (g.solicitacoes || 0) + (g.avaliacoes || 0) + (g.notificacoes || 0) + (g.contas || 0);
  c.innerHTML = _privadmCab('Guarda de dados', 'O que passou do prazo de guarda e pode ser anonimizado. Nada roda sozinho.')
    + _privadmTabela(['Dado', 'Guardar por', 'Vencidos'], [
      ['Solicitações, viagens e km', `${Number(pz.solicitacoes_anos)} anos`, `<b>${Number(g.solicitacoes)}</b>`],
      ['Avaliações', `${Number(pz.avaliacoes_anos)} anos`, `<b>${Number(g.avaliacoes)}</b>`],
      ['Avisos dentro do sistema', `${Number(pz.notificacoes_dias)} dias`, `<b>${Number(g.notificacoes)}</b>`],
      ['Contas encerradas', `${Number(pz.contas_anos)} anos`, `<b>${Number(g.contas)}</b>`]])
    + `<div style="margin:14px 0"><button type="button" class="kma-btn kma-btn-p" style="max-width:360px" data-privadm="anonimizar" ${total ? '' : 'disabled'}>Anonimizar o que passou do prazo</button></div>`
    + `<div class="kma-info">Anonimizar troca nome, e-mail e telefone por um código sem identificação e mantém data, trajeto, setor e km para a prestação de contas. Não dá para desfazer. ${ult ? `Última execução em ${escHtml(_privadmDia(ult.em))}.` : 'Ainda não foi executado.'}</div>`
    + `<h3 class="kma-lab" style="margin-top:18px;font-size:15px">Prazos de guarda</h3>
       <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4">${campo('guarda_solicitacoes_anos', 'Solicitações, viagens e km', 'anos')}${campo('guarda_avaliacoes_anos', 'Avaliações', 'anos')}${campo('guarda_notificacoes_dias', 'Avisos dentro do sistema', 'dias')}${campo('guarda_contas_anos', 'Contas encerradas', 'anos')}</div>
       <div class="kma-info" style="margin-top:10px">Os prazos são sugestão. O encarregado confirma conforme a tabela de temporalidade do município.</div>
       <div style="margin-top:10px"><button type="button" class="kma-btn kma-btn-o" style="max-width:240px" data-privadm="salvar-prazos">Salvar prazos</button></div>`;
}

function _privadmConfirmarAnonimizar() {
  _privFolha('Anonimizar dados vencidos', 'Esta ação não pode ser desfeita.',
    '<p class="kma-dica">O sistema vai anonimizar solicitações, avaliações e contas encerradas que passaram do prazo e apagar os avisos antigos. Confira a prévia antes de continuar.</p>',
    '<div class="kma-rodape-2"><button type="button" class="kma-btn kma-btn-o" data-priv="fechar">Cancelar</button><button type="button" class="kma-btn kma-btn-p priv-btn-perigo" data-privadm="anonimizar-ok">Anonimizar</button></div>');
}

async function _privadmAnonimizarOk() {
  const b = document.querySelector('[data-privadm="anonimizar-ok"]'); if (b) b.disabled = true;
  try {
    const r = await _rpcEtapa3('guarda_dados_anonimizar');
    _privFechar();
    Components.Toast.success(`Anonimizado: ${r.solicitacoes} solicitações, ${r.avaliacoes} avaliações, ${r.contas} contas.${r.avisos ? ' Houve ' + r.avisos + ' aviso(s) em tabelas extras.' : ''}`, 9000);
    carregarPrivacidadeAdmin('guarda');
  } catch (e) { if (b) b.disabled = false; Components.Toast.error(_privadmMsg(e)); }
}

async function _privadmSalvarPrazos() {
  const dados = {};
  document.querySelectorAll('#privadm-conteudo [data-chave]').forEach(i => { if (i.value) dados[i.getAttribute('data-chave')] = String(i.value); });
  try { await _rpcEtapa3('admin_privacidade_salvar', { p_dados: dados }); Components.Toast.success('Prazos salvos'); carregarPrivacidadeAdmin('guarda'); }
  catch (e) { Components.Toast.error(_privadmMsg(e)); }
}

// ---------------------------------------------------------------- encarregado e política
async function _privadmPolitica(c) {
  const info = await privInfo(true);
  const f = (chave, rot, tipo, ph) => `<label class="kma-lab" for="privadm-${chave}">${escHtml(rot)}</label>
    <input id="privadm-${chave}" data-chave="${chave}" type="${tipo || 'text'}" maxlength="300" class="input-field" style="min-height:48px" value="${escHtml(String(info[chave] || ''))}" placeholder="${escHtml(ph || '')}">`;
  c.innerHTML = _privadmCab('Encarregado e política', 'Estes dados aparecem na Política de Privacidade, aberta sem login.')
    + f('controlador', 'Controlador', 'text', 'Ex.: Secretaria Municipal de Educação de Nova Lima')
    + f('encarregado_nome', 'Nome do encarregado', 'text', 'Nome de quem a prefeitura nomeou')
    + f('encarregado_email', 'E-mail do encarregado', 'email', 'encarregado@exemplo.gov.br')
    + f('encarregado_telefone', 'Telefone do encarregado (opcional)', 'text', '(31) 0000-0000')
    + f('versao_politica', 'Versão da política', 'number', '')
    + '<div class="kma-info" style="margin-top:10px">Aumente a versão só quando o texto da política mudar de verdade. Todos os usuários verão o aviso e precisarão confirmar a leitura de novo.</div>'
    + `<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="kma-btn kma-btn-p" style="max-width:240px" data-privadm="salvar-politica">Salvar</button><button type="button" class="kma-btn kma-btn-o" style="max-width:240px" data-priv="politica">Ver a política</button></div>`;
}

async function _privadmSalvarPolitica() {
  const dados = {};
  document.querySelectorAll('#privadm-conteudo [data-chave]').forEach(i => { dados[i.getAttribute('data-chave')] = String(i.value || '').trim(); });
  if (!dados.versao_politica) delete dados.versao_politica;
  try { await _rpcEtapa3('admin_privacidade_salvar', { p_dados: dados }); await privInfo(true); Components.Toast.success('Dados salvos'); }
  catch (e) { Components.Toast.error(_privadmMsg(e)); }
}

// ---------------------------------------------------------------- registro de operações (art. 37)
const _PRIVADM_OPERACOES = [
  ['Cadastro e acesso de usuários', 'Nome, e-mail, telefone, unidade, setor, perfil; motoristas: CNH, validade, placa, modelo', 'Identificar quem pede e quem conduz as viagens', 'Execução de política pública (art. 7º, III)', 'Enquanto a conta existir; telefone e CNH saem no encerramento'],
  ['Solicitações de viagem', 'Data, horário, origem, destino, endereço de "Outro local", passageiros (quantidade), justificativa, dados de pessoa externa', 'Organizar e comprovar o transporte oficial', 'Execução de política pública (art. 7º, III)', 'Prazo de guarda de solicitações'],
  ['Km por viagem e por dia', 'Km inicial e final, motorista, data', 'Controle da frota e prestação de contas', 'Obrigação legal e política pública (art. 7º, II e III)', 'Prazo de guarda de solicitações'],
  ['Avaliações entre motorista e solicitante', 'Nota, marcadores, comentário, quem avaliou e quem foi avaliado', 'Acompanhar a qualidade do serviço', 'Execução de política pública (art. 7º, III)', 'Prazo de guarda de avaliações'],
  ['Avisos dentro do sistema', 'Mensagens sobre viagens, pedidos e prazos', 'Comunicar o usuário', 'Execução de política pública (art. 7º, III)', 'Prazo de guarda de avisos'],
  ['E-mails de aviso (Brevo)', 'Nome e e-mail do destinatário, texto do aviso', 'Avisar sobre cadastros, solicitações e agenda', 'Execução de política pública (art. 7º, III)', 'Conforme o prestador'],
  ['Agenda compartilhada com o Bora Lá', 'Placa, motorista, horário, origem, destino, quantidade, unidade, setor, telefone do setor; km do dia', 'Mostrar a agenda combinada e evitar conflito de veículos', 'Execução de política pública (art. 7º, III)', 'Sem cópia própria no Bora Lá além do necessário para exibir'],
  ['Pedidos dos titulares', 'Quem pediu, o que pediu, resposta, datas', 'Atender os direitos do art. 18', 'Obrigação legal (art. 7º, II)', 'Enquanto a conta existir e depois conforme a tabela do município']
];
function _privadmRegistro(c) {
  c.innerHTML = _privadmCab('Registro de operações', 'Lista das operações de tratamento do sistema (LGPD, art. 37). O texto completo está no documento entregue ao encarregado.')
    + _privadmTabela(['Operação', 'Dados', 'Finalidade', 'Base legal', 'Guarda'], _PRIVADM_OPERACOES.map(l => l.map(v => escHtml(v))))
    + '<p class="kma-nota">Operadores: Supabase (banco de dados e login, São Paulo), Brevo (e-mails), GitHub (hospedagem do app).</p>';
}

// ---------------------------------------------------------------- ouvintes
document.addEventListener('change', (ev) => {
  const t = ev.target && ev.target.closest && ev.target.closest('[data-privadm-filtro]');
  if (!t) return;
  _privadm[t.getAttribute('data-privadm-filtro')] = t.value;
  carregarPrivacidadeAdmin();
});

document.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-privadm]');
  if (!el) return;
  const a = el.getAttribute('data-privadm');
  const reg = _privadmReg[Number(el.getAttribute('data-i'))] || {};
  switch (a) {
    case 'aba': carregarPrivacidadeAdmin(el.getAttribute('data-a')); break;
    case 'analisar': _privadmAbrirAnalise(reg.x); break;
    case 'atender': _privadmDecidir(el.getAttribute('data-id'), true); break;
    case 'recusar': _privadmDecidir(el.getAttribute('data-id'), false); break;
    case 'anonimizar': _privadmConfirmarAnonimizar(); break;
    case 'anonimizar-ok': _privadmAnonimizarOk(); break;
    case 'salvar-prazos': _privadmSalvarPrazos(); break;
    case 'salvar-politica': _privadmSalvarPolitica(); break;
    default: break;
  }
});

window.abrirPrivacidadeAdmin = abrirPrivacidadeAdmin;
window.carregarPrivacidadeAdmin = carregarPrivacidadeAdmin;
window.privadmAtualizarBadge = privadmAtualizarBadge;
