// ============================================================
// MARKCARRO - Admin: Km pendentes, Correções de km e relatórios de km e avaliações
// ============================================================
// Layout dos esboços "gestor km" e "correção admin". "Gestor" é o admin (tipo admin
// da secretaria ativa); as RPCs do SQL 15 conferem a permissão no servidor.
// Todo texto do banco passa por escHtml; botões usam data-kmadm com índice.
// ============================================================

const _kmadm = { aba: 'pendentes', mes: '', dia: '', cond: '', status: 'pendente', tipo: 'A', visao: 'setor', dados: null };
let _kmadmReg = [];
let _kmadmRel = { titulo: '', colunas: [], linhas: [], subtitulo: '' };
let _kmadmCondutores = {};
let _kmadmItem = null;
let _kmadmCorr = null;

const _kmadmRef = (o) => { _kmadmReg.push(o); return _kmadmReg.length - 1; };
const _kmadmNum = (v) => { const n = parseInt(String(v == null ? '' : v).replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };
const _kmadmMsg = (e) => (e && (e.message || e.error_description)) || 'Não foi possível concluir. Tente de novo.';
const _kmadmTr = (t) => (t === 'volta' ? 'Volta' : 'Ida');
const _kmadmDia = (d) => (d ? formatarDataBR(String(d).slice(0, 10)).slice(0, 5) : '');
const _kmadmData = (d) => (d ? formatarDataBR(String(d).slice(0, 10)) : '');
const _kmadmMedia = (m) => (m == null ? '' : Number(m).toFixed(1).replace('.', ','));
const _kmadmKm = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR'));
const _kmadmNomeCond = (email) => _kmadmCondutores[String(email || '').trim().toLowerCase()] || email || '';
const _KMADM_NEGATIVAS = ['Atrasou', 'Direção brusca', 'Veículo sujo', 'Mudou o trajeto', 'Endereço incorreto'];

function _kmadmMeses() {
  const hoje = new Date(dataLocalISO() + 'T12:00:00');
  const out = [];
  for (let k = 0; k < 12; k++) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - k, 1, 12);
    const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const t = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    out.push([v, t.charAt(0).toUpperCase() + t.slice(1)]);
  }
  return out;
}
function _kmadmPeriodo() {
  if (_kmadm.dia) {
    const d = new Date(_kmadm.dia + 'T12:00:00'); d.setDate(d.getDate() - 1);
    const ontem = dataLocalISO(d);
    return { ini: _kmadm.dia, fim: _kmadm.dia, ant: { ini: ontem, fim: ontem } };
  }
  const [a, m] = _kmadm.mes.split('-').map(Number);
  const ini = `${a}-${String(m).padStart(2, '0')}-01`;
  const fim = dataLocalISO(new Date(a, m, 0, 12));
  return { ini, fim, ant: (() => { const d = new Date(a, m - 2, 1, 12); const f = new Date(a, m - 1, 0, 12); return { ini: dataLocalISO(d), fim: dataLocalISO(f) }; })() };
}
const _kmadmNoMes = (data) => (_kmadm.dia ? String(data || '').slice(0, 10) === _kmadm.dia : String(data || '').slice(0, 7) === _kmadm.mes);
const _kmadmPeriodoTxt = () => (_kmadm.dia ? `Dia: ${_kmadmData(_kmadm.dia)}` : `Mês: ${_kmadm.mes}`);

// ---------- abertura ----------
function abrirKmAvaliacoesAdmin(aba) {
  if (typeof aba === 'string') _kmadm.aba = aba; else _kmadm.aba = 'pendentes';
  if (!_kmadm.mes) _kmadm.mes = dataLocalISO().slice(0, 7);
  esconderTodasTelas();
  document.getElementById('tela-km-avaliacoes-admin').classList.remove('hidden');
  marcarAbaAtiva('km-avaliacoes');
  carregarKmAvaliacoesAdmin();
}
const abrirCorrecoesKmAdmin = () => abrirKmAvaliacoesAdmin('correcoes');
const abrirRelatoriosKmAdmin = () => abrirKmAvaliacoesAdmin('relatorios');

async function carregarKmAvaliacoesAdmin(aba) {
  if (aba) _kmadm.aba = aba;
  _kmadmReg = [];
  const abas = [['pendentes', 'Km pendentes'], ['correcoes', 'Correções de km'], ['relatorios', 'Relatórios']];
  const el = document.getElementById('kmadm-abas');
  if (el) {
    el.className = 'kma-pilulas';
    el.innerHTML = abas.map(([k, t]) =>
      `<button type="button" role="tab" aria-selected="${k === _kmadm.aba}" class="kma-pilula ${k === _kmadm.aba ? 'kma-on' : ''}" data-kmadm="aba" data-a="${k}">${t}${k === 'correcoes' ? ' <span id="kmadm-cont-corr" class="kma-contador hidden"></span>' : ''}</button>`).join('');
  }
  kmadmAtualizarBadge();
  const c = document.getElementById('kmadm-conteudo');
  if (!c) return;
  c.innerHTML = '<div class="kma-nota" style="text-align:center;padding:30px 0">Carregando...</div>';
  try {
    await _kmadmCarregarCondutores();
    if (_kmadm.aba === 'pendentes') await _kmadmRenderPendentes(c);
    else if (_kmadm.aba === 'correcoes') await _kmadmRenderCorrecoes(c);
    else await _kmadmRenderRelatorios(c);
  } catch (e) {
    console.error('Km e avaliações (admin):', e);
    c.innerHTML = `<p class="kma-nota" style="text-align:center;color:#b91c1c;padding:30px 0">${escHtml(_kmadmMsg(e))}</p>`;
  }
}

async function kmadmAtualizarBadge() {
  try {
    const n = Number(await _rpcEtapa3('contar_correcoes_km_pendentes')) || 0;
    ['badge-correcoes-km', 'kmadm-cont-corr'].forEach(id => {
      const b = document.getElementById(id);
      if (b) { b.textContent = n ? String(n) : ''; b.classList.toggle('hidden', !n); }
    });
  } catch (e) { /* SQL 15 ainda não instalado */ }
}

async function _kmadmCarregarCondutores() {
  try {
    const l = await listarCondutores();
    _kmadmCondutores = {};
    (l || []).forEach(x => { _kmadmCondutores[String(x.email || '').trim().toLowerCase()] = x.nome || x.email; });
  } catch (e) { _kmadmCondutores = {}; }
}

// ---------- blocos de layout ----------
function _kmadmCab(titulo, sub, comExport) {
  return `<div class="kma-cab"><div><h2>${escHtml(titulo)}</h2><p>${escHtml(sub)}</p></div>
    ${comExport ? '<div class="flex gap-2"><button type="button" class="kma-btn-sm" data-kmadm="pdf">PDF</button><button type="button" class="kma-btn-sm" data-kmadm="xlsx">Excel</button></div>' : ''}</div>`;
}
function _kmadmSelMes() {
  return `<select aria-label="Mês" data-kmadm-filtro="mes" ${_kmadm.dia ? 'disabled' : ''}>${_kmadmMeses().map(([v, t]) => `<option value="${v}" ${v === _kmadm.mes ? 'selected' : ''}>${escHtml(t)}</option>`).join('')}</select>`;
}
function _kmadmSelDia() {
  return `<input type="date" aria-label="Data específica" title="Data específica" data-kmadm-filtro="dia" value="${escHtml(_kmadm.dia)}">`
    + (_kmadm.dia ? '<button type="button" class="kma-btn-sm" data-kmadm="limpar-dia">Limpar data</button>' : '');
}
function _kmadmSelCond() {
  const opts = Object.entries(_kmadmCondutores).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  return `<select aria-label="Motorista" data-kmadm-filtro="cond"><option value="">Todos os motoristas</option>${opts.map(([e, n]) => `<option value="${escHtml(e)}" ${e === _kmadm.cond ? 'selected' : ''}>${escHtml(n)}</option>`).join('')}</select>`;
}
const _kmadmTiles = (arr) => `<div class="kma-tiles">${arr.map(([t, v, vm]) => `<div class="kma-tile"><small>${escHtml(t)}</small><b class="${vm ? 'kma-vm' : ''}">${escHtml(String(v))}</b></div>`).join('')}</div>`;
function _kmadmTabela(colunas, linhas, numeros, classes) {
  const num = new Set(numeros || []);
  return `<div style="overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px"><table class="kma-tab"><thead><tr>${colunas.map((h, i) => `<th class="${num.has(i) ? 'kma-n' : ''}">${escHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${linhas.length ? linhas.map((l, r) => `<tr class="${(classes && classes[r]) || ''}">${l.map((v, i) => `<td class="${num.has(i) ? 'kma-n' : ''}">${v == null ? '' : v}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${colunas.length}" style="text-align:center;color:#64748b;padding:28px">Nada neste período.</td></tr>`}</tbody></table></div>`;
}
function _kmadmGuardaExport(titulo, subtitulo, colunas, linhasTxt) {
  _kmadmRel = { titulo, subtitulo, colunas, linhas: linhasTxt };
}
const _kmadmTxt = (h) => String(h == null ? '' : h).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// ---------- Km pendentes ----------
async function _kmadmRenderPendentes(c) {
  {
    const [viag, todos, inicio] = await Promise.all([
      _rpcEtapa3('km_viagens_pendentes'),
      listarTodosKM().catch(() => []),
      _rpcEtapa3('inicio_km_avaliacoes').catch(() => null)
    ]);
    const hoje = dataLocalISO();
    const lim = new Date(hoje + 'T12:00:00'); lim.setDate(lim.getDate() - 3);
    const limISO = dataLocalISO(lim);
    const ini = inicio ? String(inicio).slice(0, 10) : '0000-00-00';
    const itens = [];
    (viag || []).forEach(v => itens.push({ t: 'viagem', data: String(v.data_viagem).slice(0, 10), email: String(v.email_condutor || '').toLowerCase(), nome: v.nome_condutor, v,
      pend: v.situacao === 'sem_km' ? `${_kmadmTr(v.trecho)}: ${v.origem || ''} para ${v.destino || ''}, sem km` : `${_kmadmTr(v.trecho)}: km final não informado`, ki: v.km_inicial }));
    (todos || []).filter(r => !r._nao_vinculado && !r._legado && r.km_inicial != null && (r.km_final == null || r.km_final === '')
      && String(r.data).slice(0, 10) < limISO && String(r.data).slice(0, 10) >= ini && _kmadmCondutores[String(r.email_condutor || '').trim().toLowerCase()])
      .forEach(r => itens.push({ t: 'dia', data: String(r.data).slice(0, 10), email: String(r.email_condutor).trim().toLowerCase(), nome: _kmadmNomeCond(r.email_condutor), r, pend: 'Km final do dia não informado', ki: r.km_inicial }));
    itens.sort((a, b) => b.data.localeCompare(a.data));
    _kmadm.dados = { tipo: 'pendentes', itens };
  }
  const todosItens = _kmadm.dados.itens;
  const lista = todosItens.filter(x => _kmadmNoMes(x.data) && (!_kmadm.cond || x.email === _kmadm.cond));
  const motoristas = new Set(lista.map(x => x.email)).size;
  const linhas = lista.map(x => {
    const i = _kmadmRef({ t: 'lancar', x });
    const lim = new Date(x.data + 'T12:00:00'); lim.setDate(lim.getDate() + 3);
    return [_kmadmDia(x.data), escHtml(x.nome || ''), escHtml(x.pend), `<span class="kma-lar">Encerrado em ${escHtml(_kmadmDia(dataLocalISO(lim)))}</span>`,
      `<button type="button" class="kma-btn-sm" data-kmadm="lancar" data-i="${i}">Lançar km</button>`];
  });
  _kmadmGuardaExport('Km pendentes', _kmadmPeriodoTxt(), ['Dia', 'Motorista', 'Pendência', 'Prazo do motorista'], lista.map(x => {
    const lim = new Date(x.data + 'T12:00:00'); lim.setDate(lim.getDate() + 3);
    return [_kmadmDia(x.data), x.nome || '', x.pend, 'Encerrado em ' + _kmadmDia(dataLocalISO(lim))];
  }));
  c.innerHTML = _kmadmCab('Km pendentes', 'Dias e viagens em que o motorista não informou km. O gestor lança os que passaram do prazo de 3 dias.', true)
    + `<div class="kma-filtros">${_kmadmSelMes()}${_kmadmSelDia()}${_kmadmSelCond()}</div>`
    + _kmadmTiles([['Fora do prazo', lista.length, lista.length > 0], ['Motoristas com pendência', motoristas], ['Pendências no total', todosItens.length]])
    + _kmadmTabela(['Dia', 'Motorista', 'Pendência', 'Prazo do motorista', ''], linhas)
    + '<p class="kma-nota">Lançamentos do gestor ficam registrados com nome, data e hora.</p>';
}

const _KMADM_MOTIVOS = ['Motorista esqueceu de informar', 'Problema no aparelho do motorista', 'Viagem atribuída fora do aplicativo', 'Outro motivo'];
function _kmadmAbrirLancar(item) {
  const x = item.x; _kmadmItem = x;
  kmaAbrirFolha(`Lançar km · ${x.nome || ''}`, `${x.t === 'dia' ? 'Km do dia' : _kmadmTr(x.v.trecho)} ${_kmadmDia(x.data)}, fora do prazo do motorista.`,
    `<div class="grid grid-cols-2 gap-2">
       <div><label class="kma-lab" for="kmadm-ki">Km inicial</label><div class="kma-campo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/></svg><input id="kmadm-ki" type="number" inputmode="numeric" value="${x.ki != null ? escHtml(String(x.ki)) : ''}" ${x.t === 'dia' ? 'readonly' : ''}></div></div>
       <div><label class="kma-lab" for="kmadm-kf">Km final</label><div class="kma-campo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/></svg><input id="kmadm-kf" type="number" inputmode="numeric"></div></div>
     </div>
     <label class="kma-lab" for="kmadm-motivo">Motivo do lançamento</label>
     <select id="kmadm-motivo" class="input-field" style="min-height:48px">${_KMADM_MOTIVOS.map(m => `<option>${escHtml(m)}</option>`).join('')}</select>
     <label class="kma-lab" for="kmadm-obs">Observação <span style="font-weight:400;color:#64748b">(opcional)</span></label>
     <input id="kmadm-obs" type="text" maxlength="200" class="input-field" style="min-height:48px" placeholder="Escreva uma observação">`,
    `<div class="kma-rodape-2"><button type="button" class="kma-btn kma-btn-o" data-kmadm="fechar">Cancelar</button><button type="button" class="kma-btn kma-btn-p" data-kmadm="lancar-ok">Salvar km</button></div>`);
}

async function _kmadmLancarOk() {
  const x = _kmadmItem; if (!x) return;
  const v = (id) => (document.getElementById(id) || {}).value || '';
  const ki = _kmadmNum(v('kmadm-ki')), kf = _kmadmNum(v('kmadm-kf'));
  const motivo = (v('kmadm-motivo') + (v('kmadm-obs').trim() ? ': ' + v('kmadm-obs').trim() : '')).trim();
  if (ki == null || kf == null || kf < ki) return Components.Toast.error('Confira os km informados.');
  try {
    if (x.t === 'viagem') {
      await _rpcEtapa3('admin_lancar_km_viagem', { p_solicitacao: String(x.v.solicitacao_id), p_trecho: x.v.trecho, p_km_inicial: ki, p_km_final: kf, p_motivo: motivo });
    } else {
      await atualizarKM(x.r.id, { km_final: kf, ajustado: true });
      try {
        await criarNotificacao({ email_destinatario: x.r.email_condutor, tipo: 'km_lancado', lida: false,
          mensagem: `O admin lançou o km final do dia ${formatarDataBR(x.data)}: ${kf}. Motivo: ${motivo}` });
      } catch (e2) { /* aviso é opcional */ }
    }
    _kmadmFechar(); Components.Toast.success('Km lançado');
    carregarKmAvaliacoesAdmin();
  } catch (e) { Components.Toast.error(_kmadmMsg(e)); }
}
function _kmadmFechar() { document.querySelectorAll('.kma-ov').forEach(o => o.remove()); }

// ---------- Correções ----------
async function _kmadmRenderCorrecoes(c) {
  const [pe, ap, re] = await Promise.all(['pendente', 'aprovada', 'recusada'].map(st => _rpcEtapa3('listar_correcoes_km', { p_status: st })));
  const todas = [...(pe || []), ...(ap || []), ...(re || [])];
  const dataPed = (x) => (x.pedido_em ? dataLocalISO(new Date(x.pedido_em)) : String(x.data_ref || '').slice(0, 10));
  const noMes = (x) => (_kmadm.dia ? dataPed(x) === _kmadm.dia : String(x.pedido_em || x.data_ref).slice(0, 7) === _kmadm.mes);
  const filtroC = (x) => !_kmadm.cond || String(x.email_condutor || '').toLowerCase() === _kmadm.cond;
  const lista = todas.filter(x => (x.status === _kmadm.status) && ((x.status === 'pendente' && !_kmadm.dia) || noMes(x)) && filtroC(x));
  const linhas = lista.map(x => {
    const i = _kmadmRef({ x });
    const ped = x.pedido_em ? `${_kmadmDia(x.pedido_em)} · ${formatarHoraBR(new Date(x.pedido_em).toTimeString().slice(0, 5))}` : '';
    const via = x.tipo === 'dia' ? `Dia ${_kmadmDia(x.data_ref)}` : `${x.viagem ? _kmadmTr(x.viagem.trecho) : 'Viagem'} · ${_kmadmDia(x.data_ref)}`;
    return [escHtml(ped), escHtml(x.nome_condutor || x.email_condutor || ''), escHtml(via), escHtml(_kmadmKm(x.km_final_antes)), `<b>${escHtml(_kmadmKm(x.km_final_novo))}</b>`,
      x.status === 'pendente' ? `<button type="button" class="kma-btn-sm" data-kmadm="analisar" data-i="${i}">Analisar</button>`
        : `<span class="${x.status === 'aprovada' ? 'kma-vd' : 'kma-vm'}">${x.status === 'aprovada' ? 'Aprovada' : 'Recusada'}</span>${x.motivo_decisao ? ` <span class="kma-nota">${escHtml(x.motivo_decisao)}</span>` : ''}`];
  });
  _kmadmGuardaExport('Correções de km', _kmadmPeriodoTxt(), ['Pedido', 'Motorista', 'Viagem', 'Km final salvo', 'Km final pedido', 'Situação'],
    lista.map(x => [_kmadmData(x.pedido_em), x.nome_condutor || '', x.tipo === 'dia' ? 'Dia ' + _kmadmDia(x.data_ref) : 'Viagem ' + _kmadmDia(x.data_ref), x.km_final_antes, x.km_final_novo, x.status]));
  c.innerHTML = _kmadmCab('Correções de km', 'Pedidos dos motoristas para alterar km já salvo.', true)
    + `<div class="kma-filtros">${_kmadmSelMes()}${_kmadmSelDia()}${_kmadmSelCond()}<select aria-label="Situação" data-kmadm-filtro="status">${[['pendente', 'Pendentes'], ['aprovada', 'Aprovados'], ['recusada', 'Recusados']].map(([v, t]) => `<option value="${v}" ${v === _kmadm.status ? 'selected' : ''}>${t}</option>`).join('')}</select></div>`
    + _kmadmTiles([['Pendentes', (pe || []).length, (pe || []).length > 0], [_kmadm.dia ? 'Aprovados no dia' : 'Aprovados no mês', (ap || []).filter(noMes).length], [_kmadm.dia ? 'Recusados no dia' : 'Recusados no mês', (re || []).filter(noMes).length]])
    + _kmadmTabela(['Pedido', 'Motorista', 'Viagem', 'Km salvo', 'Km pedido', ''], linhas, [3, 4])
    + '<p class="kma-nota">O histórico guarda o valor anterior, quem pediu, quem decidiu e quando.</p>';
}

function _kmadmAbrirAnalise(x) {
  _kmadmCorr = x;
  const kmv = (a, b) => (a != null && b != null) ? b - a : '';
  const via = x.tipo === 'dia' ? `Dia ${_kmadmData(x.data_ref)}` : `${x.viagem ? _kmadmTr(x.viagem.trecho) : 'Viagem'} · ${_kmadmData(x.data_ref)}`;
  const quando = x.pedido_em ? `${_kmadmDia(x.pedido_em)}, ${new Date(x.pedido_em).toTimeString().slice(0, 5)}` : '';
  const muda = (a, b) => (String(a) !== String(b) ? `<b>${escHtml(_kmadmKm(b))}</b>` : escHtml(_kmadmKm(b)));
  kmaAbrirFolha(`Pedido de ${x.nome_condutor || x.email_condutor || ''}`, `${via} · pedido em ${quando}`,
    `<div style="border:1px solid #e2e8f0;border-radius:12px;overflow:hidden"><table class="kma-tab"><thead><tr><th></th><th class="kma-n">Salvo</th><th class="kma-n">Pedido</th></tr></thead><tbody>
      <tr><td>Km inicial</td><td class="kma-n">${escHtml(_kmadmKm(x.km_inicial_antes))}</td><td class="kma-n">${muda(x.km_inicial_antes, x.km_inicial_novo)}</td></tr>
      <tr><td>Km final</td><td class="kma-n">${escHtml(_kmadmKm(x.km_final_antes))}</td><td class="kma-n">${muda(x.km_final_antes, x.km_final_novo)}</td></tr>
      <tr><td>Km ${x.tipo === 'dia' ? 'do dia' : 'da viagem'}</td><td class="kma-n">${escHtml(String(kmv(x.km_inicial_antes, x.km_final_antes)))}</td><td class="kma-n"><b>${escHtml(String(kmv(x.km_inicial_novo, x.km_final_novo)))}</b></td></tr></tbody></table></div>
     <p class="kma-dica"><b>Motivo:</b> ${escHtml(x.motivo || '')}</p>
     ${x.tipo === 'viagem' ? '<div class="kma-info">Aprovar não muda o km inicial da viagem seguinte do dia. O relatório de km mostra o salto, se houver.</div>' : '<div class="kma-info">Aprovar atualiza o km do dia no registro compartilhado com o Bora Lá.</div>'}
     <label class="kma-lab" for="kmadm-mdec">Motivo da decisão <span style="font-weight:400;color:#64748b">(obrigatório ao recusar)</span></label>
     <input id="kmadm-mdec" type="text" maxlength="300" class="input-field" style="min-height:48px" placeholder="Escreva o motivo">`,
    `<div class="kma-rodape-2"><button type="button" class="kma-btn kma-btn-o" data-kmadm="recusar">Recusar</button><button type="button" class="kma-btn kma-btn-p" data-kmadm="aprovar">Aprovar</button></div>`);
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
const _KMADM_REL = [['A', 'Avaliação dos motoristas'], ['B', 'Avaliação dos solicitantes'], ['C', 'Avaliações pendentes'], ['D', 'Km por viagem e do dia']];

async function _kmadmRenderRelatorios(c) {
  const [, tituloRel] = _KMADM_REL.find(([k]) => k === _kmadm.tipo);
  const subs = {
    A: 'Notas dadas pelos solicitantes em viagens concluídas.',
    B: 'Notas dadas pelos motoristas depois de cada viagem concluída.',
    C: 'Prazo de 3 dias depois da conclusão. Passado o prazo, a viagem consta como Sem avaliação.',
    D: 'Km das viagens e dos dias, por motorista e dia.'
  };
  c.innerHTML = `<div class="kma-pilulas">${_KMADM_REL.map(([k, t]) => `<button type="button" class="kma-pilula ${k === _kmadm.tipo ? 'kma-on' : ''}" data-kmadm="rel-tipo" data-a="${k}">${escHtml(t)}</button>`).join('')}</div>`
    + _kmadmCab(tituloRel, subs[_kmadm.tipo], true)
    + (_kmadm.tipo === 'B' ? '<div class="kma-info">Quem vê: o próprio solicitante, o gestor do setor (só o setor dele) e o admin.</div>' : '')
    + `<div class="kma-filtros">${_kmadmSelMes()}${_kmadmSelDia()}${_kmadm.tipo === 'A' || _kmadm.tipo === 'D' ? _kmadmSelCond() : ''}</div>`
    + (_kmadm.tipo === 'B' ? `<div class="kma-pilulas"><button type="button" class="kma-pilula ${_kmadm.visao === 'setor' ? 'kma-on' : ''}" data-kmadm="visao" data-a="setor">Por unidade e setor</button><button type="button" class="kma-pilula ${_kmadm.visao === 'solicitante' ? 'kma-on' : ''}" data-kmadm="visao" data-a="solicitante">Por solicitante</button></div>` : '')
    + '<div id="kmadm-rel-saida"><p class="kma-nota" style="text-align:center;padding:30px 0">Gerando...</p></div>';
  await _kmadmGerar();
}

function _kmadmSomaTags(lista) {
  const t = {};
  (lista || []).forEach(m => Object.entries(m.tags || {}).forEach(([k, n]) => { t[k] = (t[k] || 0) + n; }));
  return t;
}
function _kmadmBarras(obj, negativo, nomes) {
  const itens = Object.entries(obj).filter(([k]) => (nomes ? nomes(k) : true)).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const max = itens.length ? itens[0][1] : 1;
  return itens.length ? itens.map(([k, n]) => `<div class="kma-barra ${negativo ? 'kma-barra-neg' : ''}"><span>${escHtml(k)}</span><i><span style="width:${Math.round(100 * n / max)}%"></span></i><b style="text-align:right;font-weight:400;color:#64748b">${n}</b></div>`).join('')
    : '<p class="kma-nota">Sem registros.</p>';
}

async function _kmadmGerar() {
  const out = document.getElementById('kmadm-rel-saida');
  const p = _kmadmPeriodo();
  const mesTxt = _kmadm.dia ? _kmadmData(_kmadm.dia) : (_kmadmMeses().find(([v]) => v === _kmadm.mes) || [, _kmadm.mes])[1];
  try {
    if (_kmadm.tipo === 'A') {
      const [r, ant] = await Promise.all([_rpcEtapa3('relatorio_avaliacoes', { p_ini: p.ini, p_fim: p.fim }), _rpcEtapa3('relatorio_avaliacoes', { p_ini: p.ant.ini, p_fim: p.ant.fim }).catch(() => null)]);
      let mot = r.motoristas || [];
      if (_kmadm.cond) mot = mot.filter(m => String(m.email).toLowerCase() === _kmadm.cond);
      const mediaAnt = {}; ((ant && ant.motoristas) || []).forEach(m => { mediaAnt[String(m.email).toLowerCase()] = m.media; });
      const tot = mot.reduce((a, m) => a + m.avaliacoes, 0), conc = mot.reduce((a, m) => a + (m.concluidas || 0), 0);
      const media = tot ? mot.reduce((a, m) => a + m.media * m.avaliacoes, 0) / tot : null;
      const baixas = mot.reduce((a, m) => a + m.notas_baixas, 0);
      const linhas = mot.map(m => {
        const a = mediaAnt[String(m.email).toLowerCase()];
        const d = a != null ? Number(m.media) - Number(a) : null;
        const delta = d == null ? '' : d > 0.04 ? `<span class="kma-vd">▲ ${Math.abs(d).toFixed(1).replace('.', ',')}</span>` : d < -0.04 ? `<span class="kma-vm">▼ ${Math.abs(d).toFixed(1).replace('.', ',')}</span>` : '= 0,0';
        return [escHtml(m.nome), `<b>${escHtml(_kmadmMedia(m.media))}</b>`, m.avaliacoes, m.concluidas ? Math.round(100 * m.avaliacoes / m.concluidas) + '%' : '', m.notas_baixas, delta];
      });
      const tags = _kmadmSomaTags(mot);
      _kmadmGuardaExport('Avaliação dos motoristas', mesTxt, ['Motorista', 'Média', 'Avaliações', 'Resposta', 'Notas 1 e 2'], mot.map(m => [m.nome, _kmadmMedia(m.media), m.avaliacoes, m.concluidas ? Math.round(100 * m.avaliacoes / m.concluidas) + '%' : '', m.notas_baixas]));
      out.innerHTML = _kmadmTiles([['Média geral', _kmadmMedia(media)], ['Avaliações', tot], ['Taxa de resposta', conc ? Math.round(100 * tot / conc) + '%' : '—'], ['Notas 1 e 2', baixas, baixas > 0]])
        + _kmadmTabela(['Motorista', 'Média', 'Avaliações', 'Resposta', 'Notas 1 e 2', _kmadm.dia ? 'Dia anterior' : 'Mês anterior'], linhas, [1, 2, 3, 4, 5], mot.map(m => Number(m.media) < 4 ? 'kma-baixo' : ''))
        + `<div class="kma-barras"><div><b>Mais citados</b>${_kmadmBarras(tags, false, k => !_KMADM_NEGATIVAS.includes(k))}</div><div><b>Pontos de atenção</b>${_kmadmBarras(tags, true, k => _KMADM_NEGATIVAS.includes(k))}</div></div>`;
    } else if (_kmadm.tipo === 'B') {
      const r = await _rpcEtapa3('relatorio_avaliacoes', { p_ini: p.ini, p_fim: p.fim });
      const sol = r.solicitantes || [], set = r.setores || [];
      const tot = set.reduce((a, s) => a + s.avaliacoes, 0);
      const media = tot ? set.reduce((a, s) => a + s.media * s.avaliacoes, 0) / tot : null;
      const baixas = set.reduce((a, s) => a + s.notas_baixas, 0);
      const tags = _kmadmSomaTags(sol);
      const topTag = (o) => { const e = Object.entries(o || {}).sort((a, b) => b[1] - a[1])[0]; return e ? `${e[0]} (${e[1]})` : ''; };
      let tabela;
      if (_kmadm.visao === 'setor') {
        const tagsSetor = {};
        sol.forEach(s => { const k = (s.unidade || '') + '|' + (s.setor || ''); tagsSetor[k] = tagsSetor[k] || {}; Object.entries(s.tags || {}).forEach(([t, n]) => { tagsSetor[k][t] = (tagsSetor[k][t] || 0) + n; }); });
        const lin = set.map(s => [escHtml(`${s.unidade || ''} · ${s.setor || ''}`), `<b>${escHtml(_kmadmMedia(s.media))}</b>`, s.avaliacoes, escHtml(topTag(tagsSetor[(s.unidade || '') + '|' + (s.setor || '')]))]);
        _kmadmGuardaExport('Avaliação dos solicitantes por setor', mesTxt, ['Unidade e setor', 'Média', 'Avaliações', 'Ocorrência mais citada'], lin.map(l => l.map(_kmadmTxt)));
        tabela = _kmadmTabela(['Unidade · setor', 'Média', 'Avaliações', 'Ocorrência mais citada'], lin, [1, 2], set.map(s => Number(s.media) < 4 ? 'kma-baixo' : ''));
      } else {
        const lin = sol.map(s => [escHtml(s.nome), escHtml(`${s.unidade || ''} · ${s.setor || ''}`), `<b>${escHtml(_kmadmMedia(s.media))}</b>`, s.avaliacoes, s.notas_baixas, escHtml(topTag(s.tags))]);
        _kmadmGuardaExport('Avaliação dos solicitantes', mesTxt, ['Solicitante', 'Unidade e setor', 'Média', 'Avaliações', 'Notas 1 e 2', 'Ocorrência mais citada'], lin.map(l => l.map(_kmadmTxt)));
        tabela = _kmadmTabela(['Solicitante', 'Unidade · setor', 'Média', 'Avaliações', 'Notas 1 e 2', 'Ocorrência mais citada'], lin, [2, 3, 4], sol.map(s => Number(s.media) < 4 ? 'kma-baixo' : ''));
      }
      out.innerHTML = _kmadmTiles([['Média geral', _kmadmMedia(media)], ['Avaliações', tot], ['Setores avaliados', set.length], ['Notas 1 e 2', baixas, baixas > 0]])
        + tabela + `<div style="margin-top:14px"><b>Ocorrências negativas no período</b>${_kmadmBarras(tags, true, k => _KMADM_NEGATIVAS.includes(k))}</div>`;
    } else if (_kmadm.tipo === 'C') {
      const lista = (await _rpcEtapa3('relatorio_avaliacoes_situacao', { p_ini: p.ini, p_fim: p.fim })) || [];
      const n = lista.length, ok = lista.filter(x => x.situacao === 'avaliada').length, sem = lista.filter(x => x.situacao === 'sem_avaliacao').length, ab = n - ok - sem;
      const concl = new Set(lista.map(x => x.solicitacao_id + '|' + x.trecho)).size;
      const semanas = {};
      lista.forEach(x => {
        const d = new Date(String(x.data_viagem).slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
        const k = dataLocalISO(d); semanas[k] = semanas[k] || { tot: 0, ok: 0 }; semanas[k].tot++; if (x.situacao === 'avaliada') semanas[k].ok++;
      });
      const cols = Object.keys(semanas).sort().map(k => {
        const f = new Date(k + 'T12:00:00'), g = new Date(f); g.setDate(g.getDate() + 6);
        const pc = semanas[k].tot ? Math.round(100 * semanas[k].ok / semanas[k].tot) : 0;
        const mes = g.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
        return `<div class="kma-coluna"><b>${pc}%</b><span style="height:${Math.max(2, pc * 1.0)}px"></span>${f.getDate()} a ${g.getDate()} ${escHtml(mes)}</div>`;
      }).join('');
      const rot = { avaliada: '<span class="kma-vd">Avaliada</span>', em_aberto: '<span class="kma-lar">Em aberto</span>', sem_avaliacao: '<span class="kma-nota">Sem avaliação</span>' };
      const lin = lista.map(x => [escHtml(`${_kmadmTr(x.trecho)} · ${_kmadmDia(x.data_viagem)}`), escHtml(x.quem_avalia || ''), x.papel === 'solicitante' ? 'Solicitante' : 'Motorista', rot[x.situacao] || escHtml(x.situacao), x.estrelas ? '★'.repeat(x.estrelas) : '']);
      _kmadmGuardaExport('Avaliações pendentes e sem avaliação', mesTxt, ['Viagem', 'Quem avalia', 'Papel', 'Situação', 'Estrelas'],
        lista.map(x => [`${_kmadmTr(x.trecho)} ${_kmadmDia(x.data_viagem)}`, x.quem_avalia || '', x.papel, x.situacao === 'avaliada' ? 'Avaliada' : x.situacao === 'em_aberto' ? 'Em aberto' : 'Sem avaliação', x.estrelas || '']));
      out.innerHTML = _kmadmTiles([['Viagens concluídas', concl], ['Avaliadas no prazo', `${ok}${n ? ' · ' + Math.round(100 * ok / n) + '%' : ''}`], ['Sem avaliação (prazo encerrado)', sem, sem > 0], ['Em aberto, dentro do prazo', ab]])
        + `<div class="kma-lab">Avaliadas no prazo, por semana</div><div class="kma-colunas" style="margin-bottom:14px">${cols || '<span class="kma-nota">Sem dados.</span>'}</div>`
        + _kmadmTabela(['Viagem', 'Quem avalia', 'Papel', 'Situação', 'Estrelas'], lin);
    } else {
      const [viag, todos] = await Promise.all([_rpcEtapa3('relatorio_km_viagens', { p_ini: p.ini, p_fim: p.fim }), listarTodosKM().catch(() => [])]);
      const porDia = {};
      (viag || []).forEach(v => {
        const k = String(v.email_condutor).toLowerCase() + '|' + String(v.data_viagem).slice(0, 10);
        porDia[k] = porDia[k] || { email: String(v.email_condutor).toLowerCase(), nome: v.nome_condutor, data: String(v.data_viagem).slice(0, 10), n: 0, km: 0 };
        if (v.km_final != null && v.km_inicial != null) { porDia[k].n++; porDia[k].km += v.km_final - v.km_inicial; }
      });
      const regs = (todos || []).filter(r => !r._nao_vinculado && r.km_inicial != null && _kmadmCondutores[String(r.email_condutor || '').trim().toLowerCase()])
        .map(r => ({ email: String(r.email_condutor).trim().toLowerCase(), data: String(r.data).slice(0, 10), ki: r.km_inicial, kf: (r.km_final === '' ? null : r.km_final) }));
      const mapaReg = {}; regs.forEach(r => { mapaReg[r.email + '|' + r.data] = r; });
      const finalAnterior = (email, data) => { const a = regs.filter(r => r.email === email && r.data < data && r.kf != null).sort((x, y) => y.data.localeCompare(x.data))[0]; return a ? a.kf : null; };
      Object.keys(mapaReg).forEach(k => { const r = mapaReg[k]; if (r.data >= p.ini && r.data <= p.fim && !porDia[k]) porDia[k] = { email: r.email, nome: _kmadmNomeCond(r.email), data: r.data, n: 0, km: 0 }; });
      let linhas = Object.keys(porDia).map(k => {
        const d = porDia[k], r = mapaReg[k];
        const dia = r && r.kf != null ? r.kf - r.ki : null;
        const ant = r ? finalAnterior(d.email, d.data) : null;
        return { d, dia, sem: dia != null ? Math.max(0, dia - d.km) : null, total: dia != null ? dia : d.km, salto: (r && ant != null) ? r.ki - ant : null };
      }).filter(l => !_kmadm.cond || l.d.email === _kmadm.cond)
        .sort((a, b) => b.d.data.localeCompare(a.d.data) || String(a.d.nome).localeCompare(String(b.d.nome)));
      const somaViag = linhas.reduce((a, l) => a + l.d.km, 0), somaSem = linhas.reduce((a, l) => a + (l.sem || 0), 0), somaTotal = linhas.reduce((a, l) => a + (l.total || 0), 0);
      const saltos = linhas.reduce((a, l) => a + (l.salto > 0 ? l.salto : 0), 0);
      const lin = linhas.map(l => [escHtml(`${_kmadmDia(l.d.data)} · ${l.d.nome || _kmadmNomeCond(l.d.email)}`), l.d.n, l.d.km, l.sem == null ? '' : l.sem, `<b>${l.total == null ? '' : l.total}</b>`,
        l.salto == null ? '' : (l.salto > 0 ? `<span class="kma-lar">${l.salto}</span>` : l.salto)]);
      _kmadmGuardaExport('Km por viagem e do dia', mesTxt, ['Dia e motorista', 'Viagens', 'Km nas viagens', 'Km sem viagem', 'Total do dia', 'Salto antes do dia'],
        linhas.map(l => [`${_kmadmDia(l.d.data)} ${l.d.nome || ''}`, l.d.n, l.d.km, l.sem == null ? '' : l.sem, l.total == null ? '' : l.total, l.salto == null ? '' : l.salto]));
      out.innerHTML = _kmadmTiles([['Km total', _kmadmKm(somaTotal)], ['Km nas viagens', _kmadmKm(somaViag)], ['Km em dias sem viagem', _kmadmKm(somaSem)], ['Saltos do odômetro', _kmadmKm(saltos)]])
        + _kmadmTabela(['Dia · motorista', 'Viagens', 'Km nas viagens', 'Km sem viagem', 'Total do dia', 'Salto antes do dia'], lin, [1, 2, 3, 4, 5])
        + '<p class="kma-nota">Salto antes do dia é a diferença entre o último km final de um dia e o km inicial do dia seguinte. É só um dado para conferência: o app não bloqueia lançamento.</p>';
    }
  } catch (e) {
    console.error('Relatório km/avaliações:', e);
    if (out) out.innerHTML = `<p class="kma-nota" style="text-align:center;color:#b91c1c;padding:30px 0">${escHtml(_kmadmMsg(e))}</p>`;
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

// ---------- ouvintes ----------
document.addEventListener('change', (ev) => {
  const t = ev.target && ev.target.closest && ev.target.closest('[data-kmadm-filtro]');
  if (!t) return;
  _kmadm[t.getAttribute('data-kmadm-filtro')] = t.value;
  carregarKmAvaliacoesAdmin();
});

document.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-kmadm]');
  if (!el) return;
  const a = el.getAttribute('data-kmadm');
  const reg = _kmadmReg[Number(el.getAttribute('data-i'))] || {};
  switch (a) {
    case 'aba': carregarKmAvaliacoesAdmin(el.getAttribute('data-a')); break;
    case 'limpar-dia': _kmadm.dia = ''; carregarKmAvaliacoesAdmin(); break;
    case 'lancar': _kmadmAbrirLancar(reg); break;
    case 'lancar-ok': _kmadmLancarOk(); break;
    case 'analisar': _kmadmAbrirAnalise(reg.x); break;
    case 'aprovar': _kmadmDecidir(true); break;
    case 'recusar': _kmadmDecidir(false); break;
    case 'fechar': _kmadmFechar(); break;
    case 'rel-tipo': _kmadm.tipo = el.getAttribute('data-a'); carregarKmAvaliacoesAdmin('relatorios'); break;
    case 'visao': _kmadm.visao = el.getAttribute('data-a'); carregarKmAvaliacoesAdmin('relatorios'); break;
    case 'xlsx': _kmadmXlsx(); break;
    case 'pdf': _kmadmPdf(); break;
    default: break;
  }
});

window.abrirKmAvaliacoesAdmin = abrirKmAvaliacoesAdmin;
window.abrirCorrecoesKmAdmin = abrirCorrecoesKmAdmin;
window.abrirRelatoriosKmAdmin = abrirRelatoriosKmAdmin;
window.carregarKmAvaliacoesAdmin = carregarKmAvaliacoesAdmin;
window.kmadmAtualizarBadge = kmadmAtualizarBadge;
