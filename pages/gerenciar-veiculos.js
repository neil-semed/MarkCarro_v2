// ============================================================
// MARKCARRO - Página: Veículos (menu Cadastros)
// ============================================================
// Cada veículo pertence a UMA secretaria (ou ainda a nenhuma - "sem secretaria").
// - Admin comum: vê só os veículos da própria secretaria.
// - Gestora de frota (DVTI) e superadmin: cadastram veículos, distribuem entre
//   as secretarias e veem em qual secretaria cada um está.
// - Superadmin também usa "Trazer veículos da cooperativa" para colocar na
//   secretaria em que está trabalhando.
// Regras de verdade (tipo permitido, viagem futura, permissão) ficam no banco.

let cacheVeiculos = [];
let cacheSecretariasDestino = [];
let cacheCooperativasVeiculos = [];
let veiculosPodeGerir = false;
let veiculosSelecionados = new Set();

function _veicEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function carregarGerenciarVeiculos() {
  const tbody = document.getElementById('tb-veiculos');
  Components.Loading.show(tbody);
  veiculosPodeGerir = !!(window.podeGerirFrota && window.podeGerirFrota());
  veiculosSelecionados = new Set();
  try {
    const coops = await listarTodasCooperativas().catch(() => []);
    cacheCooperativasVeiculos = coops || [];
    if (veiculosPodeGerir) {
      const [frota, secs] = await Promise.all([listarFrotaGestao(), listarSecretariasDestino()]);
      cacheVeiculos = frota || [];
      cacheSecretariasDestino = secs || [];
    } else {
      const lista = await listarVeiculos();
      const sigla = usuarioAtual?.secretaria?.sigla || '';
      cacheVeiculos = (lista || []).map(v => ({
        ...v,
        cooperativa_nome: (cacheCooperativasVeiculos.find(c => c.id === v.cooperativa_id) || {}).nome || '',
        secretaria_sigla: sigla,
        condutores: null
      }));
      // Etapa 8: nome do condutor no cartão (Admin da secretaria enxerga os próprios condutores)
      try {
        const conds = await listarCondutores();
        cacheVeiculos.forEach(v => { v.condutor_nomes = (conds || []).filter(c => c.veiculo_id === v.id).map(c => c.nome).filter(Boolean); });
      } catch (e) { console.warn('Condutores dos veículos:', e); }
      cacheSecretariasDestino = [];
    }
    prepararTelaVeiculos();
    aplicarFiltroVeiculos();
    aplicarModoConsultaTela('gerenciar-veiculos', 'form-veiculo');
  } catch (e) {
    console.error('Erro ao carregar veículos:', e);
    tbody.innerHTML = `<tr><td colspan="10" class="text-center text-red-500 py-8">Erro ao carregar veículos.<br><span class="text-xs text-slate-500">${_veicEsc(e.message || '')}</span><br><button class="btn-outline text-xs py-1.5 px-2.5 mt-2" onclick="carregarGerenciarVeiculos()">Tentar de novo</button></td></tr>`;
    Components.Toast.error('Erro ao carregar veículos');
  }
}

function prepararTelaVeiculos() {
  const super_ = !!usuarioAtual?.superadmin;
  document.getElementById('veiculos-coluna-form')?.classList.toggle('hidden', !veiculosPodeGerir);
  const lista = document.getElementById('veiculos-coluna-lista');
  if (lista) { lista.classList.toggle('lg:col-span-2', veiculosPodeGerir); lista.classList.toggle('lg:col-span-3', !veiculosPodeGerir); }
  document.querySelectorAll('#tela-gerenciar-veiculos .veic-col-gestao').forEach(el => el.classList.toggle('hidden', !veiculosPodeGerir));
  document.getElementById('btn-trazer-veiculos')?.classList.toggle('hidden', !super_);
  document.getElementById('btn-mover-selecionados')?.classList.toggle('hidden', !veiculosPodeGerir);
  const aviso = document.getElementById('veiculos-aviso');
  if (aviso) {
    const sig = usuarioAtual?.secretaria?.sigla || 'sua secretaria';
    aviso.textContent = !veiculosPodeGerir
      ? `Veículos de ${sig}. O cadastro e a distribuição dos veículos são feitos pela gestora de frota.`
      : (super_
        ? `Você está trabalhando em ${sig}. Use "Trazer veículos da cooperativa" para colocar veículos nesta secretaria.`
        : 'Cadastre os veículos e distribua cada um para a secretaria que vai usá-lo.');
  }
  // formulário (gestão)
  const coopSel = document.getElementById('veiculo-cooperativa');
  if (coopSel) {
    const v = coopSel.value;
    coopSel.innerHTML = '<option value="">Nenhuma</option>' + cacheCooperativasVeiculos.filter(c => c.ativo !== false)
      .map(c => `<option value="${c.id}">${_veicEsc(c.nome)}</option>`).join('');
    coopSel.value = v;
  }
  const secSel = document.getElementById('veiculo-secretaria');
  if (secSel) {
    const v = secSel.value;
    secSel.innerHTML = '<option value="">Sem secretaria (ainda não distribuído)</option>' + cacheSecretariasDestino
      .map(s => `<option value="${s.id}">${_veicEsc(s.sigla)} - ${_veicEsc(s.nome)}</option>`).join('');
    secSel.value = v;
  }
  // filtros
  const fSec = document.getElementById('filtro-veiculo-secretaria');
  if (fSec) {
    const v = fSec.value;
    fSec.classList.toggle('hidden', !veiculosPodeGerir);
    fSec.innerHTML = '<option value="">Todas as secretarias</option><option value="__sem">Sem secretaria</option>' + cacheSecretariasDestino
      .map(s => `<option value="${s.id}">${_veicEsc(s.sigla)}</option>`).join('');
    fSec.value = v;
  }
  const fCoop = document.getElementById('filtro-veiculo-cooperativa');
  if (fCoop) {
    const v = fCoop.value;
    const nomes = new Map();
    cacheVeiculos.forEach(x => { if (x.cooperativa_id) nomes.set(String(x.cooperativa_id), x.cooperativa_nome || ''); });
    fCoop.innerHTML = '<option value="">Todas as cooperativas</option><option value="__nenhuma">Sem cooperativa</option>' +
      [...nomes.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([id, nome]) => `<option value="${id}">${_veicEsc(nome)}</option>`).join('');
    fCoop.value = v;
  }
}

function aplicarFiltroVeiculos() {
  const busca = (document.getElementById('filtro-veiculo-busca')?.value || '').trim().toLowerCase();
  const sec = document.getElementById('filtro-veiculo-secretaria')?.value || '';
  const coop = document.getElementById('filtro-veiculo-cooperativa')?.value || '';
  const lista = cacheVeiculos.filter(v => {
    if (busca && !`${v.placa || ''} ${v.modelo || ''}`.toLowerCase().includes(busca)) return false;
    if (sec === '__sem' ? v.secretaria_id : (sec && String(v.secretaria_id) !== sec)) return false;
    if (coop === '__nenhuma' ? v.cooperativa_id : (coop && String(v.cooperativa_id) !== coop)) return false;
    return true;
  });
  renderizarTabelaVeiculos(lista);
}

function limparFiltrosVeiculos() {
  ['filtro-veiculo-busca', 'filtro-veiculo-secretaria', 'filtro-veiculo-cooperativa'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  aplicarFiltroVeiculos();
}

let veiculosVista = 'cartoes';

function mostrarVistaVeiculos(v) {
  veiculosVista = (v === 'quadro' && !veiculosPodeGerir) ? 'cartoes' : v;
  aplicarFiltroVeiculos();
}

function _veicCondutorHtml(v) {
  const nomes = Array.isArray(v.condutor_nomes) ? v.condutor_nomes : null;
  if (nomes && nomes.length) return `<div class="vc-cond"><small>${nomes.length > 1 ? 'Condutores' : 'Condutor'}</small>${nomes.map(_veicEsc).join(', ')}</div>`;
  if (nomes && !nomes.length) return '<div class="vc-cond"><small>Condutor</small><span class="text-slate-500">Sem condutor</span></div>';
  if (v.condutores != null) return `<div class="vc-cond"><small>Condutores</small>${v.condutores}</div>`;
  return '';
}

function _veicCartaoHtml(v) {
  const g = veiculosPodeGerir;
  return `<article class="vc-card${v.ativo ? '' : ' inativo'}">
    ${g ? `<input class="vc-sel" type="checkbox" aria-label="Selecionar ${_veicEsc(v.placa)}" ${veiculosSelecionados.has(v.id) ? 'checked' : ''} onchange="alternarSelecaoVeiculo(${v.id}, this.checked)">` : ''}
    <div class="vc-topo"><div><div class="vc-placa">${_veicEsc(v.placa)}</div><div class="vc-mod">${_veicEsc(v.modelo || '')}</div></div>
      <span class="badge ${v.ativo ? 'badge-confirmada' : 'badge-cancelada'}" style="${g ? 'margin-right:28px' : ''}">${v.ativo ? 'Ativo' : 'Inativo'}</span></div>
    <div class="vc-meta"><span>${_veicEsc(v.tipo || '')}${v.capacidade == null ? '' : ' · ' + _veicEsc(v.capacidade) + ' lugares'}</span>${v.cooperativa_nome ? `<span>${_veicEsc(v.cooperativa_nome)}</span>` : ''}
      ${v.secretaria_id ? `<span>${_veicEsc(v.secretaria_sigla || '')}</span>` : '<span class="badge badge-pendente" style="white-space:nowrap">Sem secretaria</span>'}</div>
    ${_veicCondutorHtml(v)}
    ${g ? `<div class="vc-acoes"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="editarVeiculo(${v.id})">Editar</button><button class="btn-outline text-xs py-1.5 px-2.5" onclick="abrirMoverVeiculos([${v.id}])">Mover</button></div>` : ''}
  </article>`;
}

function _renderizarCartoesVeiculos(lista) {
  const box = document.getElementById('veiculos-cartoes');
  if (!box) return;
  if (!lista.length) { box.innerHTML = `<p class="text-center text-slate-500 py-8">${cacheVeiculos.length ? 'Nenhum veículo encontrado' : 'Nenhum veículo cadastrado'}</p>`; return; }
  if (veiculosVista === 'quadro') {
    const mapa = new Map();
    lista.forEach(v => {
      const k = v.secretaria_id ? String(v.secretaria_id) : '__sem';
      if (!mapa.has(k)) mapa.set(k, { nome: v.secretaria_id ? (v.secretaria_sigla || '?') : 'Sem secretaria', itens: [] });
      mapa.get(k).itens.push(v);
    });
    const cols = [...mapa.values()].sort((a, b) => (a.nome === 'Sem secretaria') - (b.nome === 'Sem secretaria') || a.nome.localeCompare(b.nome, 'pt-BR'));
    box.innerHTML = `<div class="vc-quadro">${cols.map(c => `<section class="vc-col"><h4>${_veicEsc(c.nome)}<span>${c.itens.length} veículo${c.itens.length > 1 ? 's' : ''}</span></h4>${c.itens.map(_veicCartaoHtml).join('')}</section>`).join('')}</div>`;
  } else {
    box.innerHTML = `<div class="vc-grade">${lista.map(_veicCartaoHtml).join('')}</div>`;
  }
}

function _aplicarVistaVeiculos() {
  if (veiculosVista === 'quadro' && !veiculosPodeGerir) veiculosVista = 'cartoes';
  document.getElementById('veic-vista-quadro')?.classList.toggle('hidden', !veiculosPodeGerir);
  ['cartoes', 'quadro', 'tabela'].forEach(k => document.getElementById('veic-vista-' + k)?.classList.toggle('on', veiculosVista === k));
  document.getElementById('veiculos-tabela-wrap')?.classList.toggle('hidden', veiculosVista !== 'tabela');
  document.getElementById('veiculos-cartoes')?.classList.toggle('hidden', veiculosVista === 'tabela');
}

function renderizarTabelaVeiculos(lista) {
  _aplicarVistaVeiculos();
  _renderizarCartoesVeiculos(lista);
  const tbody = document.getElementById('tb-veiculos');
  const g = veiculosPodeGerir;
  if (!lista.length) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center text-slate-500 py-8">${cacheVeiculos.length ? 'Nenhum veículo encontrado' : 'Nenhum veículo cadastrado'}</td></tr>`;
    return;
  }
  tbody.innerHTML = lista.map(v => `
    <tr>
      ${g ? `<td class="table-td"><input type="checkbox" aria-label="Selecionar ${_veicEsc(v.placa)}" ${veiculosSelecionados.has(v.id) ? 'checked' : ''} onchange="alternarSelecaoVeiculo(${v.id}, this.checked)"></td>` : ''}
      <td class="table-td font-medium" style="white-space:nowrap">${_veicEsc(v.placa)}</td>
      <td class="table-td">${_veicEsc(v.modelo || '')}</td>
      <td class="table-td">${_veicEsc(v.tipo || '')}</td>
      <td class="table-td">${v.capacidade == null ? '' : _veicEsc(v.capacidade)}</td>
      <td class="table-td">${_veicEsc(v.cooperativa_nome || '')}</td>
      <td class="table-td">${v.secretaria_id ? _veicEsc(v.secretaria_sigla || '') : '<span class="badge badge-pendente" style="white-space:nowrap">Sem secretaria</span>'}</td>
      ${g ? `<td class="table-td">${v.condutores == null ? '' : v.condutores}</td>` : ''}
      <td class="table-td"><span class="badge ${v.ativo ? 'badge-confirmada' : 'badge-cancelada'}">${v.ativo ? 'Ativo' : 'Inativo'}</span></td>
      ${g ? `<td class="table-td"><div class="flex gap-2">
          <button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="editarVeiculo(${v.id})">Editar</button>
          <button class="btn-outline text-xs py-1.5 px-2.5" onclick="abrirMoverVeiculos([${v.id}])">Mover</button>
        </div></td>` : ''}
    </tr>`).join('');
}

function alternarSelecaoVeiculo(id, marcado) {
  if (marcado) veiculosSelecionados.add(id); else veiculosSelecionados.delete(id);
}

function limparFormVeiculo() {
  document.getElementById('form-veiculo').reset();
  document.getElementById('veiculo-id-edicao').value = '';
  document.getElementById('titulo-form-veiculo').textContent = 'Novo Veículo';
  document.getElementById('btn-cancelar-edicao-veiculo').classList.add('hidden');
  document.getElementById('veiculo-box-ativo').classList.add('hidden');
  document.getElementById('veiculo-box-secretaria').classList.remove('hidden');
}

function editarVeiculo(id) {
  if (!usuarioPodeEditarTela('gerenciar-veiculos')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  const v = cacheVeiculos.find(x => x.id === id);
  if (!v) return;
  document.getElementById('veiculo-id-edicao').value = v.id;
  document.getElementById('veiculo-placa').value = v.placa || '';
  document.getElementById('veiculo-modelo').value = v.modelo || '';
  document.getElementById('veiculo-tipo').value = v.tipo || 'Carro';
  document.getElementById('veiculo-capacidade').value = v.capacidade == null ? '' : v.capacidade;
  document.getElementById('veiculo-cooperativa').value = v.cooperativa_id || '';
  document.getElementById('veiculo-ativo').checked = !!v.ativo;
  document.getElementById('veiculo-box-ativo').classList.remove('hidden');
  document.getElementById('veiculo-box-secretaria').classList.add('hidden');   // para mudar de secretaria, use "Mover"
  document.getElementById('titulo-form-veiculo').textContent = 'Editar Veículo';
  document.getElementById('btn-cancelar-edicao-veiculo').classList.remove('hidden');
  document.getElementById('form-veiculo').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function salvarVeiculoForm() {
  if (!usuarioPodeEditarTela('gerenciar-veiculos')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  const id = document.getElementById('veiculo-id-edicao').value;
  const dados = {
    placa: document.getElementById('veiculo-placa').value.trim(),
    modelo: document.getElementById('veiculo-modelo').value.trim(),
    tipo: document.getElementById('veiculo-tipo').value,
    capacidade: document.getElementById('veiculo-capacidade').value,
    cooperativa_id: document.getElementById('veiculo-cooperativa').value || null,
    ativo: id ? document.getElementById('veiculo-ativo').checked : true
  };
  if (!id) dados.secretaria_id = document.getElementById('veiculo-secretaria').value || null;
  if (!dados.placa) return Components.Toast.error('Informe a placa');
  try {
    await salvarVeiculo(id ? parseInt(id, 10) : null, dados);
    Components.Toast.success(id ? 'Veículo atualizado!' : 'Veículo cadastrado!');
    limparFormVeiculo();
    carregarGerenciarVeiculos();
  } catch (e) {
    Components.Toast.error(e.message || 'Erro ao salvar o veículo', 6000);
  }
}

// ---------- mover (distribuir) ----------
function abrirMoverVeiculos(ids) {
  if (!usuarioPodeEditarTela('gerenciar-veiculos')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  if (!ids || !ids.length) return Components.Toast.warning('Marque pelo menos um veículo');
  const placas = ids.map(i => (cacheVeiculos.find(v => v.id === i) || {}).placa).filter(Boolean).join(', ');
  const overlay = Components.Modal.show(`
    <p class="text-sm text-slate-700 mb-3">Veículo(s): <span class="font-medium">${_veicEsc(placas)}</span></p>
    <label class="block text-sm font-medium text-slate-700 mb-1">Enviar para</label>
    <select id="mover-destino" class="input-field">
      <option value="">Sem secretaria (devolver ao DVTI)</option>
      ${cacheSecretariasDestino.map(s => `<option value="${s.id}">${_veicEsc(s.sigla)} - ${_veicEsc(s.nome)}</option>`).join('')}
    </select>
    <p class="text-xs text-slate-500 mt-2">Só vai se a secretaria usar o tipo do veículo e se não houver viagem futura marcada com o condutor dele. Os condutores ligados ao veículo ficam sem veículo.</p>`, {
    title: 'Mover veículo',
    footer: '<button type="button" id="mover-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="mover-confirmar" class="btn-primary text-sm py-2 px-4">Mover</button>'
  });
  overlay.querySelector('#mover-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#mover-confirmar').onclick = async () => {
    const dest = overlay.querySelector('#mover-destino').value;
    const btn = overlay.querySelector('#mover-confirmar'); btn.disabled = true;
    try {
      const n = await moverVeiculos(ids, dest ? parseInt(dest, 10) : null);
      overlay.remove();
      Components.Toast.success(n ? `${n} veículo(s) movido(s)!` : 'Nada a mover: já estavam nessa secretaria.');
      carregarGerenciarVeiculos();
    } catch (e) {
      btn.disabled = false;
      Components.Toast.error(e.message || 'Erro ao mover', 8000);
    }
  };
}

function moverVeiculosSelecionados() { abrirMoverVeiculos([...veiculosSelecionados]); }

// ---------- superadmin: trazer veículos da cooperativa para a secretaria em uso ----------
function abrirTrazerVeiculosCooperativa() {
  if (!usuarioAtual?.superadmin) return;
  if (!usuarioPodeEditarTela('gerenciar-veiculos')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  const secId = usuarioAtual.secretaria?.id;
  const sigla = usuarioAtual.secretaria?.sigla || '';
  const coops = new Map();
  cacheVeiculos.forEach(v => { if (v.cooperativa_id) coops.set(v.cooperativa_id, v.cooperativa_nome || ('Cooperativa ' + v.cooperativa_id)); });
  if (!coops.size) return Components.Toast.warning('Nenhum veículo está ligado a uma cooperativa. Cadastre os veículos primeiro.');
  const overlay = Components.Modal.show(`
    <label class="block text-sm font-medium text-slate-700 mb-1">Cooperativa</label>
    <select id="trazer-coop" class="input-field mb-3">
      ${[...coops.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')).map(([id, nome]) => `<option value="${id}">${_veicEsc(nome)}</option>`).join('')}
    </select>
    <div id="trazer-lista" class="max-h-72 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100"></div>
    <p class="text-xs text-slate-500 mt-2">Os marcados vão para <b>${_veicEsc(sigla)}</b>. Veículos que já estão em outra secretaria só aparecem desmarcados; marcando, eles mudam para ${_veicEsc(sigla)}.</p>`, {
    title: `Trazer veículos da cooperativa para ${sigla}`,
    maxWidth: '36rem',
    footer: '<button type="button" id="trazer-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="trazer-confirmar" class="btn-primary text-sm py-2 px-4">Trazer marcados</button>'
  });
  const pintar = () => {
    const cid = parseInt(overlay.querySelector('#trazer-coop').value, 10);
    const itens = cacheVeiculos.filter(v => v.cooperativa_id === cid && v.secretaria_id !== secId);
    overlay.querySelector('#trazer-lista').innerHTML = itens.length ? itens.map(v => `
      <label class="flex items-center gap-2 px-3 py-2 text-sm">
        <input type="checkbox" class="trazer-item" value="${v.id}" ${v.secretaria_id ? '' : 'checked'}>
        <span class="font-medium">${_veicEsc(v.placa)}</span>
        <span class="text-slate-600">${_veicEsc(v.modelo || '')} · ${_veicEsc(v.tipo || '')}</span>
        <span class="ml-auto text-xs ${v.secretaria_id ? 'text-amber-700' : 'text-slate-500'}">${v.secretaria_id ? 'em ' + _veicEsc(v.secretaria_sigla || '') : 'sem secretaria'}</span>
      </label>`).join('') : '<p class="text-sm text-slate-500 p-3">Todos os veículos desta cooperativa já estão em ' + _veicEsc(sigla) + '.</p>';
  };
  overlay.querySelector('#trazer-coop').onchange = pintar;
  pintar();
  overlay.querySelector('#trazer-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#trazer-confirmar').onclick = async () => {
    const ids = [...overlay.querySelectorAll('.trazer-item:checked')].map(i => parseInt(i.value, 10));
    if (!ids.length) return Components.Toast.warning('Marque pelo menos um veículo');
    const btn = overlay.querySelector('#trazer-confirmar'); btn.disabled = true;
    try {
      const n = await moverVeiculos(ids, secId);
      overlay.remove();
      Components.Toast.success(`${n} veículo(s) em ${sigla}!`);
      carregarGerenciarVeiculos();
    } catch (e) {
      btn.disabled = false;
      Components.Toast.error(e.message || 'Erro ao trazer veículos', 8000);
    }
  };
}

window.mostrarVistaVeiculos = mostrarVistaVeiculos;
window.carregarGerenciarVeiculos = carregarGerenciarVeiculos;
window.aplicarFiltroVeiculos = aplicarFiltroVeiculos;
window.limparFiltrosVeiculos = limparFiltrosVeiculos;
window.limparFormVeiculo = limparFormVeiculo;
window.editarVeiculo = editarVeiculo;
window.salvarVeiculoForm = salvarVeiculoForm;
window.alternarSelecaoVeiculo = alternarSelecaoVeiculo;
window.abrirMoverVeiculos = abrirMoverVeiculos;
window.moverVeiculosSelecionados = moverVeiculosSelecionados;
window.abrirTrazerVeiculosCooperativa = abrirTrazerVeiculosCooperativa;
