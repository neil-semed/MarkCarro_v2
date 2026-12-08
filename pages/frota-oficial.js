// ============================================================
// MARKCARRO - Etapa 18: módulo "Frota oficial" (carros oficiais da secretaria gestora de frota)
// ============================================================
// Só aparece para quem o superadmin liberou em "Permissões de gestão" (e para o próprio superadmin).
//  - Aba "Frota oficial" no Painel da frota: visão geral dos veículos marcados como oficiais;
//  - Ficha do veículo: Resumo, Abastecimentos, Manutenção (plano de revisão), Documentos e Multas;
//  - Condutor: atalho "Registrar abastecimento" na tela Registro de KM, só do veículo oficial que está com ele.
// As regras de verdade ficam no banco (sql/12): aqui só se desenha e se chama as funções.

let foFicha = null; // { id, aba, dados, overlay }

function _foEsc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function _foMoeda(n) { return Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function _foNum(n, casas) { return n == null ? '–' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: casas == null ? 0 : casas, minimumFractionDigits: casas == null ? 0 : casas }); }
function _foHoje() { return (typeof diaBrasilia === 'function') ? diaBrasilia(0) : new Date().toISOString().slice(0, 10); }
function _foDias(iso) {
  if (!iso) return null;
  const a = Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z'), b = Date.parse(_foHoje() + 'T00:00:00Z');
  return Math.round((a - b) / 86400000);
}
function _foChip(cls, txt) { return `<span class="fo-chip fo-${cls}">${_foEsc(txt)}</span>`; }
function _foTextoVenc(dias) {
  if (dias == null) return '';
  if (dias < 0) return `vencido há ${-dias} dia${dias === -1 ? '' : 's'}`;
  if (dias === 0) return 'vence hoje';
  return `vence em ${dias} dia${dias === 1 ? '' : 's'}`;
}
function _foChipVenc(dias) { return dias == null ? '' : _foChip(dias < 0 ? 'rd' : dias <= 30 ? 'al' : 'ok', _foTextoVenc(dias)); }

// ---------- aba "Frota oficial" do Painel da frota ----------
function foHtmlPainel() {
  const todos = pfEstado.oficial || [];
  const q = String(pfEstado.busca || '').trim().toLowerCase();
  const lista = todos.filter(v => !q || `${v.placa} ${v.modelo}`.toLowerCase().includes(q));
  if (!todos.length) return '<p class="pf-vazio">Nenhum veículo marcado como <b>Frota oficial</b> ainda. Abra um veículo na aba Veículos, toque em Editar e ative “Frota oficial”.</p>';
  const alertas = todos.reduce((s, v) => s + (v.docs_alerta || 0) + (v.revisao_status === 'ok' || v.revisao_status === 'sem_plano' ? 0 : 1) + (v.multas_alerta || 0), 0);
  const gasto = todos.reduce((s, v) => s + Number(v.custo_mes || 0), 0);
  const cs = todos.filter(v => v.consumo != null).map(v => Number(v.consumo));
  const medio = cs.length ? cs.reduce((a, b) => a + b, 0) / cs.length : null;
  const kpi = (n, r, cls) => `<div class="fo-kpi"><b class="${cls || ''}">${n}</b><span>${r}</span></div>`;
  const linhas = lista.map(v => {
    const doc = v.doc_status === 'ok' ? _foChip('ok', 'Em dia') : _foChip(v.doc_status === 'vencido' ? 'rd' : 'al', v.doc_texto);
    let rev;
    if (v.revisao_status === 'sem_plano') rev = '<span class="fo-mu-txt">Sem plano</span>';
    else {
      const p = [];
      if (v.faltam_km != null) p.push(v.faltam_km <= 0 ? `vencida há ${_foNum(-v.faltam_km)} km` : `faltam ${_foNum(v.faltam_km)} km`);
      if (v.faltam_dias != null) p.push(v.faltam_dias <= 0 ? `vencida há ${-v.faltam_dias} dias` : `${v.faltam_dias} dias`);
      rev = _foChip(v.revisao_status === 'ok' ? 'ok' : v.revisao_status === 'aviso' ? 'al' : 'rd', p.join(' · ') || 'Em dia');
    }
    const multas = v.multas_pendentes ? _foChip(v.multas_alerta ? 'rd' : 'al', `${v.multas_pendentes} pendente${v.multas_pendentes === 1 ? '' : 's'}`) : '<span class="fo-mu-txt">–</span>';
    return `<tr>
      <td class="table-td"><b>${_foEsc(v.placa)}</b> <span class="fo-mu-txt">${_foEsc(v.modelo || '')}</span></td>
      <td class="table-td">${_foNum(v.km_atual)}</td><td class="table-td">${doc}</td><td class="table-td">${rev}</td>
      <td class="table-td">${v.consumo == null ? '–' : _foNum(v.consumo, 1) + ' km/l'}</td><td class="table-td">${_foMoeda(v.custo_mes)}</td><td class="table-td">${multas}</td>
      <td class="table-td"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="foAbrirFicha(${v.id})">Abrir ficha</button></td></tr>`;
  }).join('');
  return `<div class="fo-kpis">${kpi(alertas, 'avisos de vencimento, revisão e multa', alertas ? 'fo-cor-al' : '')}${kpi(todos.length, 'veículos oficiais')}${kpi(_foMoeda(gasto), 'gasto no mês (combustível e serviços)')}${kpi(medio == null ? '–' : _foNum(medio, 1) + ' km/l', 'consumo médio (últimos 90 dias)')}</div>
    <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
      <thead><tr><th class="table-th">Veículo</th><th class="table-th">KM atual</th><th class="table-th">Documentos</th><th class="table-th">Revisão</th><th class="table-th">Consumo</th><th class="table-th">Custo no mês</th><th class="table-th">Multas</th><th class="table-th"></th></tr></thead>
      <tbody>${linhas || '<tr><td class="table-td" colspan="8">Nenhum veículo encontrado.</td></tr>'}</tbody></table></div>
    <p class="text-xs text-slate-500 mt-3">O KM atual vem dos abastecimentos e serviços registrados. Consumo = KM rodado ÷ litros entre abastecimentos.</p>
    ${_foHtmlSecretarios()}`;
}

// Secretários (usuários solicitantes) que usam carro oficial sem motorista: um carro fixo por pessoa
function _foHtmlSecretarios() {
  const us = pfEstado.usuariosOficial || [];
  const linhas = us.map(u => `<tr><td class="table-td"><b>${_foEsc(u.nome)}</b> <span class="fo-mu-txt">${_foEsc(u.secretaria_sigla || '')}</span></td><td class="table-td">${_foEsc(u.email)}</td><td class="table-td">${_foEsc(u.placa)} <span class="fo-mu-txt">${_foEsc(u.modelo || '')}</span></td>
    <td class="table-td"><button class="btn-danger text-xs py-1.5 px-2.5" onclick="foRemoverVinculo('${_foEsc(u.id)}', '${_foEsc(String(u.nome || '').replace(/['\\]/g, ''))}')">Remover</button></td></tr>`).join('');
  return `<div class="fo-secao"><div class="flex flex-wrap items-center justify-between gap-2 mb-2"><div><h4 class="text-sm font-semibold text-slate-800">Usuários que dirigem carro oficial sem motorista</h4><p class="text-xs text-slate-500">Ex.: secretários. Ganham no aplicativo o Registro de KM e o abastecimento do carro vinculado.</p></div>
    <button class="btn-primary text-sm" onclick="foVincularUsuario()">+ Vincular usuário</button></div>
    <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;"><thead><tr><th class="table-th">Usuário</th><th class="table-th">E-mail</th><th class="table-th">Carro oficial</th><th class="table-th"></th></tr></thead>
    <tbody>${linhas || '<tr><td class="table-td" colspan="4">Nenhum usuário vinculado.</td></tr>'}</tbody></table></div></div>`;
}

function foVincularUsuario() {
  const carros = pfEstado.oficial || [];
  if (!carros.length) return Components.Toast.error('Marque pelo menos um veículo como Frota oficial antes.');
  const overlay = Components.Modal.show(`
    <p class="text-sm text-slate-600 mb-3">Informe o e-mail do usuário (perfil solicitante, ativo). Ele passa a ver o Registro de KM e o abastecimento do carro escolhido.</p>
    <div class="flex gap-2"><input id="fo-vu-email" type="email" class="input-field" placeholder="E-mail do usuário" aria-label="E-mail do usuário"><button type="button" id="fo-vu-buscar" class="btn-outline text-sm">Buscar</button></div>
    <div id="fo-vu-res" class="mt-3"></div>`, { title: 'Vincular usuário a carro oficial', maxWidth: '34rem', footer: '<button type="button" id="fo-vu-fechar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="fo-vu-salvar" class="btn-primary text-sm py-2 px-4" disabled>Vincular</button>' });
  overlay.style.zIndex = '10050';
  let achado = null;
  const res = overlay.querySelector('#fo-vu-res'), salvar = overlay.querySelector('#fo-vu-salvar');
  overlay.querySelector('#fo-vu-fechar').onclick = () => overlay.remove();
  const buscar = async () => {
    achado = null; salvar.disabled = true; res.innerHTML = '';
    const email = overlay.querySelector('#fo-vu-email').value.trim();
    if (!email) return Components.Toast.error('Informe o e-mail');
    try { achado = await buscarUsuarioCarroOficial(email); }
    catch (e) { res.innerHTML = `<p class="text-sm text-red-600">${_foEsc(e.message || 'Usuário não encontrado')}</p>`; return; }
    res.innerHTML = `<div class="fo-caixa"><b>${_foEsc(achado.nome)}</b> <span class="fo-mu-txt">${_foEsc(achado.secretaria_sigla || '')} · ${_foEsc(achado.email)}</span>
      ${achado.placa ? `<p class="text-xs text-amber-700 mt-1">Já vinculado ao carro ${_foEsc(achado.placa)}. Escolher outro troca o vínculo.</p>` : ''}</div>
      <label class="block text-sm font-medium text-slate-700 mt-3 mb-1" for="fo-vu-carro">Carro oficial</label>
      <select id="fo-vu-carro" class="input-field">${carros.map(c => `<option value="${c.id}"${achado.veiculo_id === c.id ? ' selected' : ''}>${_foEsc(c.placa)} · ${_foEsc(c.modelo || '')}</option>`).join('')}</select>`;
    salvar.disabled = false;
  };
  overlay.querySelector('#fo-vu-buscar').onclick = buscar;
  overlay.querySelector('#fo-vu-email').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); buscar(); } });
  salvar.onclick = async () => {
    if (!achado) return;
    salvar.disabled = true;
    try { await definirCarroOficialUsuario(achado.id, parseInt(overlay.querySelector('#fo-vu-carro').value, 10)); }
    catch (e) { salvar.disabled = false; return Components.Toast.error(e.message || 'Não foi possível vincular', 7000); }
    overlay.remove(); Components.Toast.success('Usuário vinculado!'); foAtualizarPainel();
  };
}

async function foRemoverVinculo(userId, nome) {
  if (!confirm(`Remover o carro oficial de ${nome || 'este usuário'}? Ele deixa de ver o Registro de KM e o abastecimento.`)) return;
  try { await definirCarroOficialUsuario(userId, null); Components.Toast.success('Vínculo removido.'); foAtualizarPainel(); }
  catch (e) { Components.Toast.error(e.message || 'Não foi possível remover', 6000); }
}

async function foAtualizarPainel() {
  try { pfEstado.oficial = await listarFrotaOficial(); pfEstado.usuariosOficial = await listarUsuariosCarroOficial(); } catch (e) { console.error('Frota oficial:', e); }
  if (document.getElementById('pf-detalhe')) pfDesenharDetalhe();
}

// ---------- formulário genérico em janela ----------
// campos: { id, rot, tipo: text|number|date|select|check|textarea, opcoes, req, step, dica, valor, meia }
function foForm(titulo, campos, onSalvar, extra) {
  const html = `<form id="fo-form" class="grid grid-cols-1 sm:grid-cols-2 gap-3" onsubmit="return false">${campos.map(c => {
    const span = c.meia ? '' : ' sm:col-span-2';
    if (c.tipo === 'check') return `<label class="flex items-center gap-2 text-sm text-slate-700${span}"><input type="checkbox" id="fo-${c.id}"${c.valor ? ' checked' : ''}> ${_foEsc(c.rot)}</label>`;
    const lab = `<label class="block text-sm font-medium text-slate-700 mb-1" for="fo-${c.id}">${_foEsc(c.rot)}${c.req ? ' *' : ''}</label>`;
    let inp;
    if (c.tipo === 'select') inp = `<select id="fo-${c.id}" class="input-field">${c.opcoes.map(o => `<option value="${_foEsc(o)}"${String(c.valor) === String(o) ? ' selected' : ''}>${_foEsc(o)}</option>`).join('')}</select>`;
    else if (c.tipo === 'textarea') inp = `<textarea id="fo-${c.id}" class="input-field" rows="2">${_foEsc(c.valor || '')}</textarea>`;
    else inp = `<input id="fo-${c.id}" class="input-field" type="${c.tipo || 'text'}"${c.tipo === 'number' ? ` step="${c.step || '1'}" min="0" inputmode="decimal"` : ''} value="${_foEsc(c.valor == null ? '' : c.valor)}">`;
    return `<div class="${span.trim()}">${lab}${inp}${c.dica ? `<p class="text-xs text-slate-500 mt-1">${_foEsc(c.dica)}</p>` : ''}</div>`;
  }).join('')}</form>${extra || ''}`;
  const overlay = Components.Modal.show(html, { title: titulo, maxWidth: '34rem', footer: '<button type="button" id="fo-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="fo-salvar" class="btn-primary text-sm py-2 px-4">Salvar</button>' });
  overlay.style.zIndex = '10050';
  overlay.querySelector('#fo-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#fo-salvar').onclick = async () => {
    const v = {};
    for (const c of campos) {
      const el = overlay.querySelector('#fo-' + c.id);
      v[c.id] = c.tipo === 'check' ? el.checked : el.value.trim();
      if (c.req && !v[c.id]) { Components.Toast.error('Preencha: ' + c.rot); el.focus(); return; }
    }
    const btn = overlay.querySelector('#fo-salvar'); btn.disabled = true;
    try { await onSalvar(v); overlay.remove(); }
    catch (e) { btn.disabled = false; Components.Toast.error(e.message || 'Não foi possível salvar', 7000); }
  };
  return overlay;
}

// ---------- ficha do veículo ----------
async function foAbrirFicha(id, aba) {
  Components.Toast.info('Abrindo a ficha...', 1500);
  let dados;
  try { dados = await fichaFrotaOficial(id); }
  catch (e) { return Components.Toast.error(e.message || 'Não foi possível abrir a ficha', 7000); }
  if (foFicha && foFicha.overlay) foFicha.overlay.remove();
  const overlay = Components.Modal.show('<div id="fo-ficha-corpo"></div>', { title: '<span id="fo-ficha-titulo"></span>', maxWidth: '62rem' });
  foFicha = { id, aba: aba || 'resumo', dados, overlay };
  overlay.querySelector('.modal-content').style.maxHeight = '92vh';
  overlay.querySelector('.modal-content').style.overflowY = 'auto';
  foDesenharFicha();
}

async function foRecarregarFicha() {
  if (!foFicha) return;
  try { foFicha.dados = await fichaFrotaOficial(foFicha.id); } catch (e) { return Components.Toast.error(e.message || 'Erro ao atualizar a ficha'); }
  foDesenharFicha();
  foAtualizarPainel();
}

function foMostrarAba(a) { if (foFicha) { foFicha.aba = a; foDesenharFicha(); } }

function foDesenharFicha() {
  if (!foFicha) return;
  const { dados, aba, overlay } = foFicha;
  const v = dados.veiculo, r = dados.resumo;
  const tit = overlay.querySelector('#fo-ficha-titulo'); if (tit) tit.textContent = `${v.placa} · ${v.modelo || ''}${v.secretaria_sigla ? ' · ' + v.secretaria_sigla : ''}`;
  const abas = [['resumo', 'Resumo'], ['abastecimentos', `Abastecimentos (${dados.abastecimentos.length})`], ['manutencao', 'Manutenção'], ['documentos', 'Documentos'], ['multas', `Multas (${dados.multas.length})`]];
  const corpo = { resumo: _foAbaResumo, abastecimentos: _foAbaAbastecimentos, manutencao: _foAbaManutencao, documentos: _foAbaDocumentos, multas: _foAbaMultas }[aba];
  overlay.querySelector('#fo-ficha-corpo').innerHTML = `
    <div class="pf-abas" role="tablist">${abas.map(([k, rot]) => `<button type="button" role="tab" class="pf-aba${aba === k ? ' on' : ''}" aria-selected="${aba === k}" onclick="foMostrarAba('${k}')">${rot}</button>`).join('')}</div>
    <div>${corpo(dados, r)}</div>`;
}

function _foTile(n, r) { return `<div class="fo-tile"><b>${n}</b><span>${r}</span></div>`; }

function _foAbaResumo(d, r) {
  const ab = d.abastecimentos.filter(a => _foDias(a.data) >= -90);
  let custoKm = null;
  if (ab.length >= 2) {
    const kms = ab.map(a => a.km), rod = Math.max(...kms) - Math.min(...kms);
    const primeiro = ab.reduce((m, a) => a.km < m.km ? a : m, ab[0]);
    const gasto = ab.reduce((s, a) => s + Number(a.valor), 0) - Number(primeiro.valor);
    if (rod > 0) custoKm = gasto / rod;
  }
  const av = [];
  if (r.doc_status !== 'ok') av.push(`${r.doc_status === 'vencido' ? '⛔' : '⚠️'} ${_foEsc(r.doc_texto)}${r.docs_alerta > 1 ? ` (+${r.docs_alerta - 1} outro${r.docs_alerta > 2 ? 's' : ''})` : ''}`);
  if (r.revisao_status === 'vencida') av.push('⛔ Revisão vencida');
  else if (r.revisao_status === 'aviso') av.push(`⚠️ Revisão próxima${r.faltam_km != null && r.faltam_km <= 500 ? ` (faltam ${_foNum(r.faltam_km)} km)` : ''}${r.faltam_dias != null && r.faltam_dias <= 30 ? ` (${r.faltam_dias} dias)` : ''}`);
  if (r.multas_alerta) av.push(`⚠️ ${r.multas_alerta} multa${r.multas_alerta === 1 ? '' : 's'} pendente${r.multas_alerta === 1 ? '' : 's'} vencendo em até 30 dias`);
  return `<div class="fo-tiles">${_foTile(_foNum(r.km_atual), 'KM atual')}${_foTile(r.consumo == null ? '–' : _foNum(r.consumo, 1) + ' km/l', 'consumo (90 dias)')}${_foTile(custoKm == null ? '–' : _foMoeda(custoKm), 'custo de combustível por km')}${_foTile(_foMoeda(r.custo_mes), 'gasto no mês')}</div>
    ${(d.usuarios || []).length ? `<p class="text-sm text-slate-600 mt-3">Dirigido sem motorista por: <b>${d.usuarios.map(u => _foEsc(u.nome) + (u.secretaria_sigla ? ' (' + _foEsc(u.secretaria_sigla) + ')' : '')).join(', ')}</b></p>` : ''}
    ${av.length ? `<div class="fo-avisos">${av.map(x => `<p>${x}</p>`).join('')}</div>` : '<p class="text-sm text-slate-600 mt-3">✅ Sem avisos: documentos, revisão e multas em dia.</p>'}
    <p class="text-xs text-slate-500 mt-3">O KM atual vem dos abastecimentos e serviços registrados nesta ficha.</p>`;
}

// ----- Abastecimentos -----
function _foAbaAbastecimentos(d) {
  const ab = d.abastecimentos;
  const linhas = ab.map((a, i) => {
    const ant = ab[i + 1];
    const cons = ant && a.km > ant.km ? (a.km - ant.km) / Number(a.litros) : null;
    return `<tr><td class="table-td">${formatarDataBR(a.data)}</td><td class="table-td">${_foEsc(a.por || '–')}</td><td class="table-td">${_foNum(a.km)}</td><td class="table-td">${_foNum(a.litros, 1)}</td><td class="table-td">${_foMoeda(a.valor)}</td><td class="table-td">${cons == null ? '–' : _foNum(cons, 1) + ' km/l'}</td><td class="table-td">${_foEsc(a.posto || '')}</td>
      <td class="table-td"><div class="flex gap-2"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="foEditarAbastecimento(${a.id})">Editar</button><button class="btn-danger text-xs py-1.5 px-2.5" onclick="foExcluir('abastecimento', ${a.id})">Excluir</button></div></td></tr>`;
  }).join('');
  return `<div class="flex flex-wrap gap-2 mb-3"><button class="btn-primary text-sm" onclick="foEditarAbastecimento()">+ Registrar abastecimento</button><button class="btn-outline text-sm" onclick="foExportarAbastecimentos()">Exportar Excel</button></div>
    <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;"><thead><tr><th class="table-th">Data</th><th class="table-th">Registrado por</th><th class="table-th">KM</th><th class="table-th">Litros</th><th class="table-th">Valor</th><th class="table-th">Consumo</th><th class="table-th">Posto</th><th class="table-th"></th></tr></thead>
    <tbody>${linhas || '<tr><td class="table-td" colspan="8">Nenhum abastecimento registrado.</td></tr>'}</tbody></table></div>`;
}
function foEditarAbastecimento(id) {
  const a = id ? foFicha.dados.abastecimentos.find(x => x.id === id) : null;
  foForm(a ? 'Editar abastecimento' : 'Registrar abastecimento', [
    { id: 'data', rot: 'Data', tipo: 'date', req: true, meia: true, valor: a ? a.data : _foHoje() },
    { id: 'km', rot: 'KM no painel', tipo: 'number', req: true, meia: true, valor: a ? a.km : '' },
    { id: 'litros', rot: 'Litros', tipo: 'number', step: '0.01', req: true, meia: true, valor: a ? a.litros : '' },
    { id: 'valor', rot: 'Valor (R$)', tipo: 'number', step: '0.01', req: true, meia: true, valor: a ? a.valor : '' },
    { id: 'posto', rot: 'Posto (opcional)', tipo: 'text', valor: a ? a.posto : '' }
  ], async (v) => {
    await salvarRegistroFrota('abastecimento', foFicha.id, { id: a ? a.id : null, data: v.data, km: v.km, litros: v.litros, valor: v.valor, posto: v.posto });
    Components.Toast.success(a ? 'Abastecimento atualizado!' : 'Abastecimento registrado!'); foRecarregarFicha();
  });
}
function foExportarAbastecimentos() {
  if (typeof XLSX === 'undefined') return Components.Toast.error('Biblioteca de exportação não carregada');
  const f = foFicha.dados;
  const linhas = f.abastecimentos.map(a => ({ Data: formatarDataBR(a.data), 'Registrado por': a.por || '', KM: a.km, Litros: Number(a.litros), 'Valor (R$)': Number(a.valor), Posto: a.posto || '' }));
  const ws = XLSX.utils.json_to_sheet(linhas), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Abastecimentos');
  XLSX.writeFile(wb, `abastecimentos_${String(f.veiculo.placa).replace(/[^A-Za-z0-9]/g, '')}.xlsx`);
}

// ----- Manutenção e plano de revisão -----
function _foAbaManutencao(d, r) {
  const p = d.plano;
  let plano;
  if (!p) plano = '<p class="text-sm text-slate-600">Sem plano de revisão. Defina o intervalo (em KM, em meses ou os dois) para receber o aviso.</p>';
  else {
    const partes = [];
    if (p.intervalo_km) partes.push(`a cada ${_foNum(p.intervalo_km)} km`);
    if (p.intervalo_meses) partes.push(`a cada ${p.intervalo_meses} meses`);
    const st = { ok: _foChip('ok', 'Em dia'), aviso: _foChip('al', 'Revisão próxima'), vencida: _foChip('rd', 'Revisão vencida') }[r.revisao_status] || '';
    const prox = [];
    if (r.faltam_km != null) prox.push(r.faltam_km <= 0 ? `passou ${_foNum(-r.faltam_km)} km` : `faltam ${_foNum(r.faltam_km)} km`);
    if (r.faltam_dias != null) prox.push(r.faltam_dias <= 0 ? `passou ${-r.faltam_dias} dias` : `faltam ${r.faltam_dias} dias`);
    plano = `<p class="text-sm"><b>Plano:</b> revisão ${partes.join(' ou ')} (o que vier primeiro) ${st}</p>
      <p class="text-xs text-slate-500 mt-1">Última revisão: ${p.ultima_data ? formatarDataBR(p.ultima_data) : '–'}${p.ultima_km != null ? ' · ' + _foNum(p.ultima_km) + ' km' : ''}${prox.length ? ' · ' + prox.join(' · ') : ''}. Avisa quando faltarem 500 km ou 30 dias.</p>`;
  }
  const linhas = d.manutencoes.map(m => `<tr><td class="table-td">${formatarDataBR(m.data)}</td><td class="table-td">${_foEsc(m.servico)}${m.revisao ? ' ' + _foChip('ok', 'Revisão') : ''}</td><td class="table-td">${_foEsc(m.oficina || '')}</td><td class="table-td">${_foNum(m.km)}</td><td class="table-td">${_foMoeda(m.valor)}</td>
    <td class="table-td"><div class="flex gap-2"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="foEditarManutencao(${m.id})">Editar</button><button class="btn-danger text-xs py-1.5 px-2.5" onclick="foExcluir('manutencao', ${m.id})">Excluir</button></div></td></tr>`).join('');
  return `<div class="fo-caixa">${plano}<div class="mt-2"><button class="btn-outline text-sm" onclick="foEditarPlano()">${p ? 'Alterar plano' : 'Definir plano'}</button>${p ? ' <button class="btn-outline text-sm" onclick="foExcluir(\'plano\', 0)">Remover plano</button>' : ''}</div></div>
    <div class="flex flex-wrap gap-2 my-3"><button class="btn-primary text-sm" onclick="foEditarManutencao()">+ Registrar serviço</button></div>
    <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;"><thead><tr><th class="table-th">Data</th><th class="table-th">Serviço</th><th class="table-th">Oficina</th><th class="table-th">KM</th><th class="table-th">Valor</th><th class="table-th"></th></tr></thead>
    <tbody>${linhas || '<tr><td class="table-td" colspan="6">Nenhum serviço registrado.</td></tr>'}</tbody></table></div>`;
}
function foEditarPlano() {
  const p = foFicha.dados.plano;
  foForm(p ? 'Alterar plano de revisão' : 'Definir plano de revisão', [
    { id: 'intervalo_km', rot: 'Revisar a cada (km)', tipo: 'number', meia: true, valor: p ? p.intervalo_km : '', dica: 'Ex.: 10000. Deixe em branco para controlar só por tempo.' },
    { id: 'intervalo_meses', rot: 'Revisar a cada (meses)', tipo: 'number', meia: true, valor: p ? p.intervalo_meses : '', dica: 'Ex.: 6. Deixe em branco para controlar só por KM.' },
    { id: 'ultima_data', rot: 'Data da última revisão', tipo: 'date', meia: true, valor: p ? p.ultima_data : '' },
    { id: 'ultima_km', rot: 'KM da última revisão', tipo: 'number', meia: true, valor: p ? p.ultima_km : '' }
  ], async (v) => {
    await salvarRegistroFrota('plano', foFicha.id, { intervalo_km: v.intervalo_km, intervalo_meses: v.intervalo_meses, ultima_data: v.ultima_data, ultima_km: v.ultima_km });
    Components.Toast.success('Plano salvo!'); foRecarregarFicha();
  });
}
function foEditarManutencao(id) {
  const m = id ? foFicha.dados.manutencoes.find(x => x.id === id) : null;
  foForm(m ? 'Editar serviço' : 'Registrar serviço', [
    { id: 'data', rot: 'Data', tipo: 'date', req: true, meia: true, valor: m ? m.data : _foHoje() },
    { id: 'km', rot: 'KM do veículo', tipo: 'number', meia: true, valor: m ? m.km : '' },
    { id: 'servico', rot: 'Serviço', tipo: 'text', req: true, valor: m ? m.servico : '' },
    { id: 'oficina', rot: 'Oficina', tipo: 'text', meia: true, valor: m ? m.oficina : '' },
    { id: 'valor', rot: 'Valor (R$)', tipo: 'number', step: '0.01', meia: true, valor: m ? m.valor : '' },
    { id: 'obs', rot: 'Observação', tipo: 'textarea', valor: m ? m.obs : '' },
    { id: 'revisao', rot: 'É a revisão do plano (reinicia a contagem de KM e meses)', tipo: 'check', valor: m ? m.revisao : false }
  ], async (v) => {
    await salvarRegistroFrota('manutencao', foFicha.id, { id: m ? m.id : null, data: v.data, km: v.km, servico: v.servico, oficina: v.oficina, valor: v.valor, obs: v.obs, revisao: v.revisao });
    Components.Toast.success(m ? 'Serviço atualizado!' : 'Serviço registrado!'); foRecarregarFicha();
  });
}

// ----- Documentos -----
function _foAbaDocumentos(d) {
  const rot = x => x.tipo === 'CRLV' ? 'CRLV / licenciamento' : x.tipo === 'Outro' ? (x.nome || 'Outro') : x.tipo;
  const linhas = d.documentos.map(x => `<tr><td class="table-td">${_foEsc(rot(x))}</td><td class="table-td">${x.isento ? 'Isento' : formatarDataBR(x.vencimento)}</td><td class="table-td">${x.isento ? _foChip('ok', 'Isento') : _foChipVenc(_foDias(x.vencimento))}</td>
    <td class="table-td"><div class="flex gap-2"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="foEditarDocumento(${x.id})">Editar</button><button class="btn-danger text-xs py-1.5 px-2.5" onclick="foExcluir('documento', ${x.id})">Excluir</button></div></td></tr>`).join('');
  return `<div class="flex flex-wrap gap-2 mb-3"><button class="btn-primary text-sm" onclick="foEditarDocumento()">+ Adicionar documento</button></div>
    <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;"><thead><tr><th class="table-th">Documento</th><th class="table-th">Vencimento</th><th class="table-th">Situação</th><th class="table-th"></th></tr></thead>
    <tbody>${linhas || '<tr><td class="table-td" colspan="4">Nenhum documento cadastrado. Cadastre CRLV, seguro e IPVA para receber os avisos.</td></tr>'}</tbody></table></div>
    <p class="text-xs text-slate-500 mt-3">Avisa 30 dias antes do vencimento. IPVA de órgão público costuma ser isento: marque “Isento” e não haverá aviso.</p>`;
}
function foEditarDocumento(id) {
  const x = id ? foFicha.dados.documentos.find(y => y.id === id) : null;
  const ov = foForm(x ? 'Editar documento' : 'Adicionar documento', [
    { id: 'tipo', rot: 'Documento', tipo: 'select', opcoes: ['CRLV', 'Seguro', 'IPVA', 'Outro'], valor: x ? x.tipo : 'CRLV', meia: true },
    { id: 'nome', rot: 'Nome (se “Outro”)', tipo: 'text', meia: true, valor: x ? x.nome : '' },
    { id: 'vencimento', rot: 'Vencimento', tipo: 'date', meia: true, valor: x ? x.vencimento : '' },
    { id: 'isento', rot: 'Isento (sem vencimento)', tipo: 'check', valor: x ? x.isento : false },
    { id: 'obs', rot: 'Observação', tipo: 'textarea', valor: x ? x.obs : '' }
  ], async (v) => {
    await salvarRegistroFrota('documento', foFicha.id, { id: x ? x.id : null, tipo: v.tipo, nome: v.nome, vencimento: v.isento ? '' : v.vencimento, isento: v.isento, obs: v.obs });
    Components.Toast.success('Documento salvo!'); foRecarregarFicha();
  });
}

// ----- Multas -----
function _foAbaMultas(d) {
  const tot = d.multas.filter(m => m.situacao === 'Pendente').reduce((s, m) => s + Number(m.valor), 0);
  const linhas = d.multas.map(m => {
    const dias = m.situacao === 'Pendente' ? _foDias(m.vencimento) : null;
    const sit = m.situacao === 'Paga' ? _foChip('ok', 'Paga') : m.situacao === 'Em recurso' ? _foChip('mu', 'Em recurso') : (dias != null && dias <= 30 ? _foChip(dias < 0 ? 'rd' : 'al', 'Pendente · ' + _foTextoVenc(dias)) : _foChip('al', 'Pendente'));
    return `<tr><td class="table-td">${formatarDataBR(m.data)}</td><td class="table-td">${_foEsc(m.infracao)}</td><td class="table-td">${_foEsc(m.condutor_nome || '')}</td><td class="table-td">${_foMoeda(m.valor)}</td><td class="table-td">${m.vencimento ? formatarDataBR(m.vencimento) : '–'}</td><td class="table-td">${sit}</td>
      <td class="table-td"><div class="flex gap-2"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="foEditarMulta(${m.id})">Editar</button><button class="btn-danger text-xs py-1.5 px-2.5" onclick="foExcluir('multa', ${m.id})">Excluir</button></div></td></tr>`;
  }).join('');
  return `<div class="flex flex-wrap items-center gap-3 mb-3"><button class="btn-primary text-sm" onclick="foEditarMulta()">+ Registrar multa</button><span class="text-sm text-slate-600">Pendentes: <b>${_foMoeda(tot)}</b></span></div>
    <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;"><thead><tr><th class="table-th">Data</th><th class="table-th">Infração</th><th class="table-th">Condutor</th><th class="table-th">Valor</th><th class="table-th">Vencimento</th><th class="table-th">Situação</th><th class="table-th"></th></tr></thead>
    <tbody>${linhas || '<tr><td class="table-td" colspan="7">Nenhuma multa registrada.</td></tr>'}</tbody></table></div>`;
}
function foEditarMulta(id) {
  const m = id ? foFicha.dados.multas.find(y => y.id === id) : null;
  foForm(m ? 'Editar multa' : 'Registrar multa', [
    { id: 'data', rot: 'Data da infração', tipo: 'date', req: true, meia: true, valor: m ? m.data : _foHoje() },
    { id: 'vencimento', rot: 'Vencimento do pagamento', tipo: 'date', meia: true, valor: m ? m.vencimento : '' },
    { id: 'infracao', rot: 'Infração', tipo: 'text', req: true, valor: m ? m.infracao : '' },
    { id: 'condutor_nome', rot: 'Condutor', tipo: 'text', meia: true, valor: m ? m.condutor_nome : '' },
    { id: 'valor', rot: 'Valor (R$)', tipo: 'number', step: '0.01', meia: true, valor: m ? m.valor : '' },
    { id: 'situacao', rot: 'Situação', tipo: 'select', opcoes: ['Pendente', 'Paga', 'Em recurso'], valor: m ? m.situacao : 'Pendente', meia: true },
    { id: 'obs', rot: 'Observação', tipo: 'textarea', valor: m ? m.obs : '' }
  ], async (v) => {
    await salvarRegistroFrota('multa', foFicha.id, { id: m ? m.id : null, data: v.data, infracao: v.infracao, valor: v.valor, condutor_nome: v.condutor_nome, vencimento: v.vencimento, situacao: v.situacao, obs: v.obs });
    Components.Toast.success('Multa salva!'); foRecarregarFicha();
  });
}

async function foExcluir(tipo, id) {
  const nomes = { abastecimento: 'este abastecimento', manutencao: 'este serviço', documento: 'este documento', multa: 'esta multa', plano: 'o plano de revisão' };
  if (!confirm(`Excluir ${nomes[tipo] || 'este registro'}? Não é possível desfazer.`)) return;
  try { await excluirRegistroFrota(tipo, foFicha.id, id); Components.Toast.success('Excluído.'); foRecarregarFicha(); }
  catch (e) { Components.Toast.error(e.message || 'Não foi possível excluir', 6000); }
}

// ---------- Condutor: atalho de abastecimento na tela Registro de KM ----------
async function foCarregarAtalhoCondutor() {
  const box = document.getElementById('km-atalho-oficial');
  if (!box) return;
  box.innerHTML = '';
  const v = await meuVeiculoOficial();
  if (!v || !v.id) return;
  window._foMeuVeiculo = v;
  box.innerHTML = `<div class="border-t border-slate-200 mt-6 pt-4">
    <h3 class="text-sm font-semibold text-slate-700 mb-1">Carro oficial ${_foEsc(v.placa)}</h3>
    <p class="text-xs text-slate-500 mb-3">${_foEsc(v.modelo || '')}${v.ultimo_km != null ? ' · último abastecimento aos ' + _foNum(v.ultimo_km) + ' km' : ''}</p>
    <button type="button" class="btn-primary w-full" onclick="foAbrirAbastecimentoCondutor()">⛽ Registrar abastecimento</button></div>`;
}

function foAbrirAbastecimentoCondutor() {
  const v = window._foMeuVeiculo || {};
  foForm('Registrar abastecimento', [
    { id: 'km', rot: 'KM no painel', tipo: 'number', req: true, meia: true, valor: '' },
    { id: 'litros', rot: 'Litros', tipo: 'number', step: '0.01', req: true, meia: true },
    { id: 'valor', rot: 'Valor (R$)', tipo: 'number', step: '0.01', req: true, meia: true },
    { id: 'posto', rot: 'Posto (opcional)', tipo: 'text', meia: true }
  ], async (x) => {
    await registrarAbastecimentoCondutor(parseInt(x.km, 10), parseFloat(String(x.litros).replace(',', '.')), parseFloat(String(x.valor).replace(',', '.')), x.posto);
    Components.Toast.success('Abastecimento registrado!');
    foCarregarAtalhoCondutor();
  }, `<p class="text-xs text-slate-500 mt-3">Veículo ${_foEsc(v.placa || '')}. O registro vale para hoje.</p>`);
}

// Secretário/solicitante com carro oficial vinculado: mostra o Registro de KM (que traz o abastecimento) na navegação.
async function foAtivarNavSolicitante() {
  const v = await meuVeiculoOficial();
  if (!v || v.via !== 'solicitante') return;
  window._foSolicitanteComCarro = true;
  ['topo-registrar-km', 'bnav-registrar-km', 'side-registrar-km'].forEach(id => document.getElementById(id)?.classList.remove('hidden'));
}

window.foHtmlPainel = foHtmlPainel;
window.foVincularUsuario = foVincularUsuario;
window.foRemoverVinculo = foRemoverVinculo;
window.foAtivarNavSolicitante = foAtivarNavSolicitante;
window.foAtualizarPainel = foAtualizarPainel;
window.foAbrirFicha = foAbrirFicha;
window.foMostrarAba = foMostrarAba;
window.foEditarAbastecimento = foEditarAbastecimento;
window.foExportarAbastecimentos = foExportarAbastecimentos;
window.foEditarPlano = foEditarPlano;
window.foEditarManutencao = foEditarManutencao;
window.foEditarDocumento = foEditarDocumento;
window.foEditarMulta = foEditarMulta;
window.foExcluir = foExcluir;
window.foCarregarAtalhoCondutor = foCarregarAtalhoCondutor;
window.foAbrirAbastecimentoCondutor = foAbrirAbastecimentoCondutor;
