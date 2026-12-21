// ============================================================
// MARKCARRO - Admin: Km e avaliações
// ============================================================
// Quatro abas: Km pendentes, Correções de km, Relatórios (A a D).
// "Gestor" aqui é o admin (tipo admin, da secretaria ativa); as RPCs do
// SQL 15 conferem a permissão no servidor. Todo texto do banco passa por
// escHtml; botões usam data-kmadm com índice (sem dados dentro de onclick).
// ============================================================

let _kmadmAba = 'pendentes';
let _kmadmReg = [];
let _kmadmOv = null;
let _kmadmRel = { titulo: '', colunas: [], linhas: [], subtitulo: '' };
let _kmadmRelTipo = 'A';
let _kmadmRelVisao = 'setor';
let _kmadmFiltroCorr = 'pendente';
let _kmadmCondutores = {};

const _kmadmRef = (o) => { _kmadmReg.push(o); return _kmadmReg.length - 1; };
const _kmadmNum = (v) => { const n = parseInt(String(v == null ? '' : v).replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };
const _kmadmMsg = (e) => (e && (e.message || e.error_description)) || 'Não foi possível concluir. Tente de novo.';
const _kmadmTr = (t) => (t === 'volta' ? 'Volta' : 'Ida');
const _kmadmData = (d) => (d ? formatarDataBR(String(d).slice(0, 10)) : '');
const _kmadmMedia = (m) => (m == null ? '' : Number(m).toFixed(2).replace('.', ','));

function abrirKmAvaliacoesAdmin() {
  esconderTodasTelas();
  document.getElementById('tela-km-avaliacoes-admin').classList.remove('hidden');
  marcarAbaAtiva('km-avaliacoes');
  carregarKmAvaliacoesAdmin();
}

async function carregarKmAvaliacoesAdmin(aba) {
  if (aba) _kmadmAba = aba;
  _kmadmReg = [];
  const abas = [['pendentes', 'Km pendentes'], ['correcoes', 'Correções de km'], ['relatorios', 'Relatórios']];
  const el = document.getElementById('kmadm-abas');
  if (el) {
    el.innerHTML = abas.map(([k, t]) =>
      `<button type="button" role="tab" aria-selected="${k === _kmadmAba}" class="kma-aba ${k === _kmadmAba ? 'kma-on' : ''}" data-kmadm="aba" data-a="${k}">${t}${k === 'correcoes' ? ' <span id="kmadm-cont-corr" class="kma-contador hidden"></span>' : ''}</button>`).join('');
  }
  kmadmAtualizarBadge();
  const c = document.getElementById('kmadm-conteudo');
  if (!c) return;
  c.innerHTML = '<div class="text-sm text-slate-500 py-8 text-center">Carregando...</div>';
  try {
    if (_kmadmAba === 'pendentes') await _kmadmRenderPendentes(c);
    else if (_kmadmAba === 'correcoes') await _kmadmRenderCorrecoes(c);
    else _kmadmRenderRelatorios(c);
  } catch (e) {
    console.error('Km e avaliações (admin):', e);
    c.innerHTML = `<p class="text-sm text-red-600 py-6 text-center">${escHtml(_kmadmMsg(e))}</p>`;
  }
}

async function kmadmAtualizarBadge() {
  try {
    const n = Number(await _rpcEtapa3('contar_correcoes_km_pendentes')) || 0;
    const b = document.getElementById('badge-correcoes-km');
    if (b) { b.textContent = n ? String(n) : ''; b.classList.toggle('hidden', !n); }
    const c = document.getElementById('kmadm-cont-corr');
    if (c) { c.textContent = n ? String(n) : ''; c.classList.toggle('hidden', !n); }
  } catch (e) { /* SQL 15 ainda não instalado */ }
}

function _kmadmFolha(titulo, corpo, rodape) {
  if (_kmadmOv) { Components.Modal.close(_kmadmOv); _kmadmOv = null; }
  _kmadmOv = Components.Modal.show(corpo, { title: escHtml(titulo), footer: rodape || '', maxWidth: '30rem' });
}
function _kmadmFechar() { if (_kmadmOv) { Components.Modal.close(_kmadmOv); _kmadmOv = null; } }

async function _kmadmCarregarCondutores() {
  try {
    const l = await listarCondutores();
    _kmadmCondutores = {};
    (l || []).forEach(x => { _kmadmCondutores[String(x.email || '').trim().toLowerCase()] = x.nome || x.email; });
  } catch (e) { _kmadmCondutores = {}; }
}
const _kmadmNomeCond = (email) => _kmadmCondutores[String(email || '').trim().toLowerCase()] || email || '';

// ---------- Km pendentes ----------
async function _kmadmRenderPendentes(c) {
  await _kmadmCarregarCondutores();
  const [viag, todos, inicio] = await Promise.all([
    _rpcEtapa3('km_viagens_pendentes'),
    listarTodosKM().catch(() => []),
    _rpcEtapa3('inicio_km_avaliacoes').catch(() => null)
  ]);
  const hoje = dataLocalISO();
  const limite = new Date(hoje + 'T12:00:00'); limite.setDate(limite.getDate() - 3);
  const limISO = dataLocalISO(limite);
  const ini = inicio ? String(inicio).slice(0, 10) : '0000-00-00';
  const dias = (todos || []).filter(r => !r._nao_vinculado && !r._legado && r.km_inicial != null && (r.km_final == null || r.km_final === '')
    && String(r.data).slice(0, 10) < limISO && String(r.data).slice(0, 10) >= ini
    && _kmadmCondutores[String(r.email_condutor || '').trim().toLowerCase()])
    .sort((a, b) => String(b.data).localeCompare(String(a.data)));

  const linhasV = (viag || []).map(v => {
    const i = _kmadmRef({ t: 'viagem', v });
    return `<tr><td>${_kmadmData(v.data_viagem)}</td><td>${escHtml(v.nome_condutor || '')}</td>
      <td>${_kmadmTr(v.trecho)}: ${escHtml(v.origem || '')} para ${escHtml(v.destino || '')}</td>
      <td>${v.situacao === 'sem_km' ? 'Sem km' : `Sem km final (inicial ${escHtml(String(v.km_inicial))})`}</td>
      <td><button type="button" class="btn-primary text-xs py-2 px-3" data-kmadm="lancar" data-i="${i}">Lançar km</button></td></tr>`;
  }).join('');
  const linhasD = dias.map(r => {
    const i = _kmadmRef({ t: 'dia', r });
    return `<tr><td>${_kmadmData(r.data)}</td><td>${escHtml(_kmadmNomeCond(r.email_condutor))}</td><td>Km do dia</td>
      <td>Sem km final (inicial ${escHtml(String(r.km_inicial))})</td>
      <td><button type="button" class="btn-primary text-xs py-2 px-3" data-kmadm="lancar" data-i="${i}">Lançar km</button></td></tr>`;
  }).join('');

  c.innerHTML = `<p class="text-sm text-slate-600 mb-3">Viagens e dias com mais de 3 dias, sem km completo. O motorista não lança mais; o lançamento é seu.</p>
    <div class="table-container" style="overflow-x:auto"><table class="w-full text-sm" style="border-collapse:collapse">
      <thead><tr><th class="table-th">Data</th><th class="table-th">Motorista</th><th class="table-th">Item</th><th class="table-th">Situação</th><th class="table-th"></th></tr></thead>
      <tbody>${linhasV + linhasD || '<tr><td colspan="5" class="text-center text-slate-500 py-8">Nenhuma pendência.</td></tr>'}</tbody></table></div>`;
}

function _kmadmAbrirLancar(item) {
  const dia = item.t === 'dia';
  const ki = dia ? item.r.km_inicial : item.v.km_inicial;
  const alvo = dia ? `Km do dia ${_kmadmData(item.r.data)}, ${escHtml(_kmadmNomeCond(item.r.email_condutor))}`
    : `${_kmadmTr(item.v.trecho)} de ${_kmadmData(item.v.data_viagem)}, ${escHtml(item.v.nome_condutor || '')}`;
  _kmadmItem = item;
  _kmadmFolha('Lançar km',
    `<p class="text-sm text-slate-700 mb-3">${alvo}</p>
     <div class="grid grid-cols-2 gap-2 mb-3">
       <div><label class="block text-sm font-medium text-slate-700 mb-1" for="kmadm-ki">Km inicial</label>
         <input id="kmadm-ki" type="number" inputmode="numeric" class="input-field" value="${ki != null ? escHtml(String(ki)) : ''}" ${dia ? 'readonly' : ''}></div>
       <div><label class="block text-sm font-medium text-slate-700 mb-1" for="kmadm-kf">Km final</label>
         <input id="kmadm-kf" type="number" inputmode="numeric" class="input-field"></div>
     </div>
     <label class="block text-sm font-medium text-slate-700 mb-1" for="kmadm-motivo">Motivo do lançamento</label>
     <textarea id="kmadm-motivo" rows="2" maxlength="300" class="input-field" placeholder="Ex: motorista esqueceu de lançar"></textarea>`,
    `<button type="button" class="btn-outline" data-kmadm="fechar">Cancelar</button><button type="button" class="btn-primary" data-kmadm="lancar-ok">Lançar km</button>`);
}
let _kmadmItem = null;

async function _kmadmLancarOk() {
  const item = _kmadmItem; if (!item) return;
  const v = (id) => (document.getElementById(id) || {}).value || '';
  const ki = _kmadmNum(v('kmadm-ki')), kf = _kmadmNum(v('kmadm-kf')), motivo = v('kmadm-motivo').trim();
  if (ki == null || kf == null || kf < ki) return Components.Toast.error('Confira os km informados.');
  if (motivo.length < 5) return Components.Toast.error('Informe o motivo do lançamento.');
  try {
    if (item.t === 'viagem') {
      await _rpcEtapa3('admin_lancar_km_viagem', { p_solicitacao: String(item.v.solicitacao_id), p_trecho: item.v.trecho, p_km_inicial: ki, p_km_final: kf, p_motivo: motivo });
    } else {
      await atualizarKM(item.r.id, { km_final: kf, ajustado: true });
      try {
        await criarNotificacao({ email_destinatario: item.r.email_condutor, tipo: 'km_lancado', lida: false,
          mensagem: `O admin lançou o km final do dia ${formatarDataBR(String(item.r.data).slice(0, 10))}: ${kf}. Motivo: ${motivo}` });
      } catch (e2) { /* aviso é opcional */ }
    }
    _kmadmFechar(); Components.Toast.success('Km lançado');
    carregarKmAvaliacoesAdmin();
  } catch (e) { Components.Toast.error(_kmadmMsg(e)); }
}

// ---------- Correções ----------
async function _kmadmRenderCorrecoes(c) {
  const lista = await _rpcEtapa3('listar_correcoes_km', { p_status: _kmadmFiltroCorr });
  const filtros = [['pendente', 'Pendentes'], ['aprovada', 'Aprovadas'], ['recusada', 'Recusadas']].map(([k, t]) =>
    `<button type="button" class="kma-aba ${k === _kmadmFiltroCorr ? 'kma-on' : ''}" data-kmadm="filtro-corr" data-a="${k}">${t}</button>`).join('');
  const linhas = (lista || []).map(x => {
    const i = _kmadmRef({ x });
    return `<tr><td>${_kmadmData(x.data_ref)}</td><td>${escHtml(x.nome_condutor || x.email_condutor || '')}</td><td>${x.tipo === 'dia' ? 'Km do dia' : 'Km da viagem'}</td>
      <td>${escHtml(String(x.km_inicial_antes))} a ${escHtml(String(x.km_final_antes))}</td><td>${escHtml(String(x.km_inicial_novo))} a ${escHtml(String(x.km_final_novo))}</td>
      <td>${x.status === 'pendente' ? `<button type="button" class="btn-primary text-xs py-2 px-3" data-kmadm="analisar" data-i="${i}">Analisar</button>`
        : `${x.status === 'aprovada' ? 'Aprovada' : 'Recusada'}${x.motivo_decisao ? `, ${escHtml(x.motivo_decisao)}` : ''}`}</td></tr>`;
  }).join('');
  c.innerHTML = `<div class="flex flex-wrap gap-2 mb-3">${filtros}</div>
    <div class="table-container" style="overflow-x:auto"><table class="w-full text-sm" style="border-collapse:collapse">
      <thead><tr><th class="table-th">Data</th><th class="table-th">Motorista</th><th class="table-th">Item</th><th class="table-th">Salvo</th><th class="table-th">Pedido</th><th class="table-th">Situação</th></tr></thead>
      <tbody>${linhas || '<tr><td colspan="6" class="text-center text-slate-500 py-8">Nenhum pedido.</td></tr>'}</tbody></table></div>`;
}

let _kmadmCorr = null;
function _kmadmAbrirAnalise(x) {
  _kmadmCorr = x;
  const rod = (a, b) => (a != null && b != null) ? `${a} a ${b} (${b - a} km)` : '';
  _kmadmFolha('Analisar correção',
    `<p class="text-sm text-slate-700 mb-1">${escHtml(x.nome_condutor || x.email_condutor || '')}, ${x.tipo === 'dia' ? 'km do dia' : 'km da viagem'} de ${_kmadmData(x.data_ref)}</p>
     <div class="grid grid-cols-2 gap-2 my-3">
       <div class="kma-caixa"><p class="kma-caixa-t">Salvo</p><p class="text-sm">${escHtml(rod(x.km_inicial_antes, x.km_final_antes))}</p></div>
       <div class="kma-caixa"><p class="kma-caixa-t">Pedido</p><p class="text-sm">${escHtml(rod(x.km_inicial_novo, x.km_final_novo))}</p></div>
     </div>
     <p class="text-sm text-slate-700 mb-3">Motivo do motorista: ${escHtml(x.motivo || '')}</p>
     <label class="block text-sm font-medium text-slate-700 mb-1" for="kmadm-mdec">Motivo da recusa (obrigatório ao recusar)</label>
     <textarea id="kmadm-mdec" rows="2" maxlength="300" class="input-field"></textarea>`,
    `<button type="button" class="btn-outline" data-kmadm="fechar">Fechar</button><button type="button" class="btn-danger" data-kmadm="recusar">Recusar</button><button type="button" class="btn-success" data-kmadm="aprovar">Aprovar</button>`);
}

async function _kmadmDecidir(aprovar) {
  const x = _kmadmCorr; if (!x) return;
  const motivo = ((document.getElementById('kmadm-mdec') || {}).value || '').trim();
  if (!aprovar && motivo.length < 3) return Components.Toast.error('Informe o motivo da recusa.');
  try {
    if (aprovar && x.tipo === 'dia') {
      // o km do dia fica no registro compartilhado com o Bora Lá: aplica ali e depois registra a decisão
      const idRef = /^\d+$/.test(String(x.ref_dia)) ? Number(x.ref_dia) : String(x.ref_dia);
      await atualizarKM(idRef, { km_inicial: x.km_inicial_novo, km_final: x.km_final_novo, ajustado: true });
    }
    await _rpcEtapa3('decidir_correcao_km', { p_id: x.id, p_aprovar: !!aprovar, p_motivo: aprovar ? null : motivo });
    _kmadmFechar();
    Components.Toast.success(aprovar ? 'Correção aprovada' : 'Correção recusada');
    carregarKmAvaliacoesAdmin();
  } catch (e) { Components.Toast.error(_kmadmMsg(e)); }
}

// ---------- Relatórios ----------
function _kmadmRenderRelatorios(c) {
  const hoje = dataLocalISO();
  const d = new Date(hoje + 'T12:00:00'); d.setDate(d.getDate() - 30);
  const tipos = [['A', 'Avaliação dos motoristas'], ['B', 'Avaliação dos solicitantes'], ['C', 'Avaliações pendentes'], ['D', 'Km por viagem e do dia']];
  c.innerHTML = `<div class="flex flex-wrap gap-2 mb-3">${tipos.map(([k, t]) =>
      `<button type="button" class="kma-aba ${k === _kmadmRelTipo ? 'kma-on' : ''}" data-kmadm="rel-tipo" data-a="${k}">${t}</button>`).join('')}</div>
    <div class="flex flex-wrap items-end gap-2 mb-3">
      <div><label class="block text-xs text-slate-600 mb-1" for="kmadm-ini">De</label><input id="kmadm-ini" type="date" class="input-field" value="${dataLocalISO(d)}"></div>
      <div><label class="block text-xs text-slate-600 mb-1" for="kmadm-fim">Até</label><input id="kmadm-fim" type="date" class="input-field" value="${hoje}"></div>
      ${_kmadmRelTipo === 'B' ? `<div><label class="block text-xs text-slate-600 mb-1" for="kmadm-visao">Agrupar por</label>
        <select id="kmadm-visao" class="input-field"><option value="setor" ${_kmadmRelVisao === 'setor' ? 'selected' : ''}>Unidade e setor</option><option value="solicitante" ${_kmadmRelVisao === 'solicitante' ? 'selected' : ''}>Solicitante</option></select></div>` : ''}
      <button type="button" class="btn-primary" data-kmadm="gerar">Gerar</button>
      <button type="button" class="btn-outline" data-kmadm="xlsx">Excel</button>
      <button type="button" class="btn-outline" data-kmadm="pdf">PDF</button>
    </div>
    <div id="kmadm-rel-saida"><p class="text-sm text-slate-500 py-6 text-center">Escolha o período e toque em Gerar.</p></div>`;
  _kmadmRel = { titulo: '', colunas: [], linhas: [], subtitulo: '' };
}

function _kmadmTopTags(obj) {
  return Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, n]) => `${t} (${n})`).join(', ');
}

function _kmadmMostrar(titulo, subtitulo, colunas, linhas, resumo) {
  _kmadmRel = { titulo, subtitulo, colunas, linhas };
  const out = document.getElementById('kmadm-rel-saida'); if (!out) return;
  out.innerHTML = `${resumo || ''}<div class="table-container" style="overflow-x:auto"><table class="w-full text-sm" style="border-collapse:collapse">
    <thead><tr>${colunas.map(h => `<th class="table-th">${escHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${linhas.length ? linhas.map(l => `<tr>${l.map(v => `<td>${escHtml(v == null ? '' : String(v))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${colunas.length}" class="text-center text-slate-500 py-8">Nenhum dado no período.</td></tr>`}</tbody></table></div>`;
}

async function _kmadmGerar() {
  const ini = (document.getElementById('kmadm-ini') || {}).value, fim = (document.getElementById('kmadm-fim') || {}).value;
  if (!ini || !fim || ini > fim) return Components.Toast.error('Confira o período.');
  const per = `${formatarDataBR(ini)} a ${formatarDataBR(fim)}`;
  const out = document.getElementById('kmadm-rel-saida');
  if (out) out.innerHTML = '<p class="text-sm text-slate-500 py-6 text-center">Gerando...</p>';
  try {
    if (_kmadmRelTipo === 'A' || _kmadmRelTipo === 'B') {
      const r = await _rpcEtapa3('relatorio_avaliacoes', { p_ini: ini, p_fim: fim });
      if (_kmadmRelTipo === 'A') {
        const linhas = (r.motoristas || []).map(m => [m.nome, _kmadmMedia(m.media), m.avaliacoes, m.notas_baixas, m.concluidas,
          m.concluidas ? Math.round(100 * m.avaliacoes / m.concluidas) + '%' : '', _kmadmTopTags(m.tags)]);
        _kmadmMostrar('Avaliação dos motoristas', per, ['Motorista', 'Média', 'Avaliações', 'Notas 1 e 2', 'Viagens concluídas', 'Com avaliação', 'Ocorrências mais citadas'], linhas);
      } else {
        _kmadmRelVisao = (document.getElementById('kmadm-visao') || {}).value || _kmadmRelVisao;
        if (_kmadmRelVisao === 'setor') {
          _kmadmMostrar('Avaliação dos solicitantes por setor', per, ['Unidade', 'Setor', 'Média', 'Avaliações', 'Notas 1 e 2'],
            (r.setores || []).map(s => [s.unidade, s.setor, _kmadmMedia(s.media), s.avaliacoes, s.notas_baixas]));
        } else {
          _kmadmMostrar('Avaliação dos solicitantes', per, ['Solicitante', 'Unidade', 'Setor', 'Média', 'Avaliações', 'Notas 1 e 2', 'Ocorrências mais citadas'],
            (r.solicitantes || []).map(s => [s.nome, s.unidade, s.setor, _kmadmMedia(s.media), s.avaliacoes, s.notas_baixas, _kmadmTopTags(s.tags)]));
        }
      }
    } else if (_kmadmRelTipo === 'C') {
      const lista = await _rpcEtapa3('relatorio_avaliacoes_situacao', { p_ini: ini, p_fim: fim });
      const sem = {};
      (lista || []).forEach(x => {
        const d = new Date(String(x.data_viagem).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        const k = dataLocalISO(d);
        sem[k] = sem[k] || { tot: 0, ok: 0, sem: 0, aberto: 0 };
        sem[k].tot++; if (x.situacao === 'avaliada') sem[k].ok++; else if (x.situacao === 'sem_avaliacao') sem[k].sem++; else sem[k].aberto++;
      });
      const semanas = Object.keys(sem).sort().reverse().map(k => `<tr><td>Semana de ${_kmadmData(k)}</td><td>${sem[k].tot}</td><td>${sem[k].ok}</td><td>${sem[k].aberto}</td><td>${sem[k].sem}</td><td>${sem[k].tot ? Math.round(100 * sem[k].ok / sem[k].tot) + '%' : ''}</td></tr>`).join('');
      const resumo = `<div class="table-container mb-4" style="overflow-x:auto"><table class="w-full text-sm" style="border-collapse:collapse"><thead><tr><th class="table-th">Semana</th><th class="table-th">Possíveis</th><th class="table-th">Avaliadas</th><th class="table-th">Em aberto</th><th class="table-th">Sem avaliação</th><th class="table-th">Taxa</th></tr></thead><tbody>${semanas || '<tr><td colspan="6" class="text-center text-slate-500 py-4">Nenhum dado no período.</td></tr>'}</tbody></table></div>`;
      const rot = { avaliada: 'Avaliada', em_aberto: 'Em aberto', sem_avaliacao: 'Sem avaliação' };
      _kmadmMostrar('Avaliações pendentes', per, ['Data da viagem', 'Trecho', 'Quem avalia', 'Papel', 'Situação', 'Estrelas'],
        (lista || []).map(x => [_kmadmData(x.data_viagem), _kmadmTr(x.trecho), x.quem_avalia, x.papel === 'solicitante' ? 'Solicitante' : 'Motorista', rot[x.situacao] || x.situacao, x.estrelas || '']), resumo);
    } else {
      await _kmadmCarregarCondutores();
      const [viag, todos] = await Promise.all([_rpcEtapa3('relatorio_km_viagens', { p_ini: ini, p_fim: fim }), listarTodosKM().catch(() => [])]);
      const porDia = {};
      (viag || []).forEach(v => {
        const k = v.email_condutor + '|' + String(v.data_viagem).slice(0, 10);
        porDia[k] = porDia[k] || { email: v.email_condutor, nome: v.nome_condutor, data: String(v.data_viagem).slice(0, 10), n: 0, km: 0 };
        if (v.km_final != null && v.km_inicial != null) { porDia[k].n++; porDia[k].km += v.km_final - v.km_inicial; }
      });
      // registros do dia (bridge), só dos condutores desta secretaria
      const regs = (todos || []).filter(r => !r._nao_vinculado && r.km_inicial != null && _kmadmCondutores[String(r.email_condutor || '').trim().toLowerCase()])
        .map(r => ({ email: String(r.email_condutor).trim().toLowerCase(), data: String(r.data).slice(0, 10), ki: r.km_inicial, kf: (r.km_final === '' ? null : r.km_final) }));
      const mapaReg = {};
      regs.forEach(r => { mapaReg[r.email + '|' + r.data] = r; });
      const finalAnterior = (email, data) => {
        const ant = regs.filter(r => r.email === email && r.data < data && r.kf != null).sort((a, b) => b.data.localeCompare(a.data))[0];
        return ant ? ant.kf : null;
      };
      Object.keys(mapaReg).forEach(k => { const r = mapaReg[k]; if (r.data >= ini && r.data <= fim && !porDia[k]) porDia[k] = { email: r.email, nome: _kmadmNomeCond(r.email), data: r.data, n: 0, km: 0 }; });
      const linhas = Object.keys(porDia).map(k => {
        const p = porDia[k], r = mapaReg[k];
        const diaKm = r && r.kf != null ? r.kf - r.ki : null;
        const sem = diaKm != null ? Math.max(0, diaKm - p.km) : null;
        const ant = r ? finalAnterior(p.email, p.data) : null;
        const salto = (r && ant != null) ? r.ki - ant : null;
        return [p.data, p.nome || _kmadmNomeCond(p.email), p.n, p.km, sem == null ? '' : sem, diaKm == null ? '' : diaKm, salto == null ? '' : salto];
      }).sort((a, b) => String(b[0]).localeCompare(String(a[0])) || String(a[1]).localeCompare(String(b[1])))
        .map(l => [_kmadmData(l[0]), ...l.slice(1)]);
      _kmadmMostrar('Km por viagem e km do dia', per, ['Data', 'Motorista', 'Viagens', 'Km nas viagens', 'Km sem viagem', 'Total do dia', 'Salto antes do dia'], linhas,
        '<p class="text-xs text-slate-500 mb-2">Salto antes do dia é a diferença entre o km inicial do dia e o km final do dia anterior. Serve de conferência e não bloqueia nada.</p>');
    }
  } catch (e) {
    console.error('Relatório km/avaliações:', e);
    if (out) out.innerHTML = `<p class="text-sm text-red-600 py-6 text-center">${escHtml(_kmadmMsg(e))}</p>`;
  }
}

function _kmadmXlsx() {
  if (typeof XLSX === 'undefined') return Components.Toast.error('Biblioteca de exportação não carregada');
  if (!_kmadmRel.linhas.length) return Components.Toast.warning('Não há dados para exportar');
  const objs = _kmadmRel.linhas.map(l => { const o = {}; _kmadmRel.colunas.forEach((c, i) => { o[c] = l[i]; }); return o; });
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(objs), _kmadmRel.titulo.replace(/[:\\/?*\[\]]/g, '-').slice(0, 30));
  XLSX.writeFile(livro, `MarkCarro_${_kmadmRel.titulo.replace(/[^\wÀ-ú]+/g, '_')}.xlsx`);
}

function _kmadmPdf() {
  if (typeof window.jspdf === 'undefined') return Components.Toast.error('Biblioteca de geração de PDF não carregada');
  if (!_kmadmRel.linhas.length) return Components.Toast.warning('Não há dados para gerar o relatório');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(13); doc.setFont('helvetica', 'bold');
  doc.text(`MarkCarro | ${_kmadmRel.titulo}`, 10, 12);
  doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139);
  doc.text(`${(window.CONFIG && CONFIG.ORGAO) || 'SEMED Nova Lima'} | ${_kmadmRel.subtitulo}`, 10, 17);
  doc.autoTable({ startY: 21, head: [_kmadmRel.colunas], body: _kmadmRel.linhas.map(l => l.map(v => (v == null ? '' : String(v)))),
    styles: { fontSize: 8, cellPadding: 1.8 }, headStyles: { fillColor: [4, 74, 170] } });
  doc.save(`markcarro-${_kmadmRel.titulo.replace(/[^\wÀ-ú]+/g, '-').toLowerCase()}-${Date.now()}.pdf`);
}

// ---------- ouvinte de clique ----------
document.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-kmadm]');
  if (!el) return;
  const a = el.getAttribute('data-kmadm');
  const reg = _kmadmReg[Number(el.getAttribute('data-i'))] || {};
  switch (a) {
    case 'aba': carregarKmAvaliacoesAdmin(el.getAttribute('data-a')); break;
    case 'filtro-corr': _kmadmFiltroCorr = el.getAttribute('data-a'); carregarKmAvaliacoesAdmin('correcoes'); break;
    case 'lancar': _kmadmAbrirLancar(reg); break;
    case 'lancar-ok': _kmadmLancarOk(); break;
    case 'analisar': _kmadmAbrirAnalise(reg.x); break;
    case 'aprovar': _kmadmDecidir(true); break;
    case 'recusar': _kmadmDecidir(false); break;
    case 'fechar': _kmadmFechar(); break;
    case 'rel-tipo': _kmadmRelTipo = el.getAttribute('data-a'); _kmadmRenderRelatorios(document.getElementById('kmadm-conteudo')); break;
    case 'gerar': _kmadmGerar(); break;
    case 'xlsx': _kmadmXlsx(); break;
    case 'pdf': _kmadmPdf(); break;
    default: break;
  }
});

window.abrirKmAvaliacoesAdmin = abrirKmAvaliacoesAdmin;
window.carregarKmAvaliacoesAdmin = carregarKmAvaliacoesAdmin;
window.kmadmAtualizarBadge = kmadmAtualizarBadge;
