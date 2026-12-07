// ============================================================
// MARKCARRO - Página: Designações e KM da frota (gestora de frota / superadmin)
// ============================================================
// Designações: o condutor continua ligado à secretaria dele; por um período
// (pode ser um dia só) trabalha para outra secretaria. Acaba sozinha.
// KM: soma por secretaria e por veículo. O KM fica no banco do Bora Lá; aqui
// o sistema junta os registros com "quem dirige qual veículo" e com as
// designações (no dia da designação, o KM conta para quem recebeu o condutor).

let cacheDesignacoes = [];
let cacheFrotaDesig = [];
let cacheSecretariasFrota = [];
let ultimoRelatorioKm = null;

function _frEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mostrarAbaFrota(aba) {
  const km = aba === 'km';
  document.getElementById('frota-painel-designacoes')?.classList.toggle('hidden', km);
  document.getElementById('frota-painel-km')?.classList.toggle('hidden', !km);
  const a = document.getElementById('frota-aba-designacoes'), b = document.getElementById('frota-aba-km');
  if (a) a.className = (km ? 'btn-outline' : 'btn-primary') + ' text-sm';
  if (b) b.className = (km ? 'btn-primary' : 'btn-outline') + ' text-sm';
  a?.setAttribute('aria-selected', String(!km)); b?.setAttribute('aria-selected', String(km));
  if (km) prepararPeriodoKmFrota();
}

async function carregarGerenciarFrota() {
  const tbody = document.getElementById('tb-designacoes');
  Components.Loading.show(tbody);
  mostrarAbaFrota(document.getElementById('frota-painel-km')?.classList.contains('hidden') ? 'designacoes' : 'km');
  try {
    const [lista, condutores, frota, secs] = await Promise.all([listarDesignacoes(), listarCondutores(), listarFrotaGestao(), listarSecretariasDestino()]);
    cacheDesignacoes = lista || [];
    cacheFrotaDesig = frota || [];
    cacheSecretariasFrota = secs || [];
    const minha = usuarioAtual?.secretaria?.id;
    const proprios = (condutores || []).filter(c => c.secretaria_id === minha);
    document.getElementById('desig-condutor').innerHTML = '<option value="">Selecione...</option>' +
      proprios.map(c => `<option value="${c.id}">${_frEsc(c.nome)}</option>`).join('');
    document.getElementById('desig-destino').innerHTML = '<option value="">Selecione...</option>' +
      cacheSecretariasFrota.filter(s => s.id !== minha).map(s => `<option value="${s.id}">${_frEsc(s.sigla)} - ${_frEsc(s.nome)}</option>`).join('');
    document.getElementById('desig-veiculo').innerHTML = '<option value="">Sem veículo definido</option>' +
      cacheFrotaDesig.filter(v => v.ativo).map(v => `<option value="${v.id}">${_frEsc(v.placa)}${v.modelo ? ' - ' + _frEsc(v.modelo) : ''}${v.secretaria_sigla ? ' (' + _frEsc(v.secretaria_sigla) + ')' : ''}</option>`).join('');
    const hoje = diaBrasilia(0);
    const ini = document.getElementById('desig-inicio'), fim = document.getElementById('desig-fim');
    ini.min = hoje; fim.min = hoje;
    if (!ini.value) ini.value = hoje;
    if (!fim.value) fim.value = hoje;
    renderizarDesignacoes();
    aplicarModoConsultaTela('gerenciar-frota', 'form-designacao');
  } catch (e) {
    console.error('Erro ao carregar designações:', e);
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-red-500 py-8">Erro ao carregar.<br><span class="text-xs text-slate-500">${_frEsc(e.message || '')}</span><br><button class="btn-outline text-xs py-1.5 px-2.5 mt-2" onclick="carregarGerenciarFrota()">Tentar de novo</button></td></tr>`;
    Components.Toast.error('Erro ao carregar designações');
  }
}

function _periodoDesig(d) {
  const a = formatarDataBR(d.data_inicio), b = formatarDataBR(d.data_fim);
  return a === b ? a : `${a} a ${b}`;
}

function renderizarDesignacoes() {
  const tbody = document.getElementById('tb-designacoes');
  if (!cacheDesignacoes.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-slate-500 py-8">Nenhuma designação ainda</td></tr>';
    return;
  }
  const minha = usuarioAtual?.secretaria?.id;
  const classe = { Ativa: 'badge-confirmada', Futura: 'badge-pendente', Encerrada: 'badge-cancelada', Cancelada: 'badge-cancelada' };
  tbody.innerHTML = cacheDesignacoes.map(d => `
    <tr>
      <td class="table-td">${_frEsc(d.condutor_nome)}</td>
      <td class="table-td">${_frEsc(d.origem_sigla)} → ${_frEsc(d.destino_sigla)}</td>
      <td class="table-td">${_periodoDesig(d)}</td>
      <td class="table-td">${_frEsc(d.veiculo_placa || '')}</td>
      <td class="table-td"><span class="badge ${classe[d.situacao] || ''}">${_frEsc(d.situacao)}</span></td>
      <td class="table-td">${(d.situacao === 'Ativa' || d.situacao === 'Futura') && d.origem_id === minha
        ? `<button class="btn-danger text-xs py-1.5 px-2.5" onclick="cancelarDesignacaoLista(${d.id})">Cancelar</button>` : ''}</td>
    </tr>`).join('');
}

async function salvarDesignacaoForm() {
  if (!usuarioPodeEditarTela('gerenciar-frota')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  const condutor = document.getElementById('desig-condutor').value;
  const destino = document.getElementById('desig-destino').value;
  const inicio = document.getElementById('desig-inicio').value;
  const fim = document.getElementById('desig-fim').value;
  const veiculo = document.getElementById('desig-veiculo').value;
  if (!condutor || !destino || !inicio || !fim) return Components.Toast.error('Preencha condutor, secretaria e período');
  if (fim < inicio) return Components.Toast.error('A data final não pode ser anterior à inicial');
  const nome = document.getElementById('desig-condutor').selectedOptions[0]?.textContent || '';
  const sigla = (document.getElementById('desig-destino').selectedOptions[0]?.textContent || '').split(' - ')[0];
  if (!confirm(`Designar ${nome} para ${sigla} de ${formatarDataBR(inicio)} a ${formatarDataBR(fim)}?`)) return;
  try {
    await designarCondutor(condutor, parseInt(destino, 10), inicio, fim, veiculo ? parseInt(veiculo, 10) : null);
    Components.Toast.success('Designação criada!');
    document.getElementById('form-designacao').reset();
    document.getElementById('desig-inicio').value = '';
    document.getElementById('desig-fim').value = '';
    carregarGerenciarFrota();
  } catch (e) {
    Components.Toast.error(e.message || 'Erro ao designar', 7000);
  }
}

async function cancelarDesignacaoLista(id) {
  if (!usuarioPodeEditarTela('gerenciar-frota')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  const d = cacheDesignacoes.find(x => x.id === id);
  if (!d) return;
  if (!confirm(`Cancelar a designação de ${d.condutor_nome} para ${d.destino_sigla} (${_periodoDesig(d)})?`)) return;
  try {
    await cancelarDesignacao(id);
    Components.Toast.success('Designação cancelada!');
    carregarGerenciarFrota();
  } catch (e) {
    Components.Toast.error(e.message || 'Erro ao cancelar');
  }
}

// ---------- KM por secretaria e por veículo ----------
function prepararPeriodoKmFrota() {
  const ini = document.getElementById('frota-km-ini'), fim = document.getElementById('frota-km-fim');
  if (ini && !ini.value) { const hoje = diaBrasilia(0); ini.value = hoje.slice(0, 8) + '01'; fim.value = hoje; }
}

function _normPlaca(p) { return String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

// Função pura (testável): junta os registros de KM com a base da frota.
function agregarKmFrota(registros, base, ini, fim) {
  const condPorEmail = new Map((base.condutores || []).map(c => [String(c.email || '').toLowerCase(), c]));
  const veicPorId = new Map((base.veiculos || []).map(v => [v.id, v]));
  const veicPorPlaca = new Map((base.veiculos || []).map(v => [_normPlaca(v.placa), v]));
  const porSec = new Map(), porVeic = new Map();
  let total = 0, abertos = 0, naoIdentificados = 0;
  const somar = (mapa, chave, init, km, veicKey) => {
    const o = mapa.get(chave) || Object.assign({ km: 0, registros: 0, veiculos: new Set() }, init);
    o.km += km; o.registros += 1; if (veicKey) o.veiculos.add(veicKey);
    mapa.set(chave, o);
  };
  (registros || []).forEach(r => {
    const dia = String(r.data || '').slice(0, 10);
    if (!dia || dia < ini || dia > fim) return;
    if (r.km_final == null || r.km_final === '' || Number(r.km_final) < Number(r.km_inicial)) { abertos++; return; }
    const km = Number(r.km_final) - Number(r.km_inicial);
    const email = String(r.email_condutor || '').trim().toLowerCase();
    const cond = email ? condPorEmail.get(email) : null;
    const desig = email ? (base.designacoes || []).find(d => d.email === email && d.data_inicio <= dia && dia <= d.data_fim) : null;
    let secId = null, veic = null;
    if (desig) {
      secId = desig.destino_id;
      veic = (desig.veiculo_id && veicPorId.get(desig.veiculo_id)) || (desig.placa && veicPorPlaca.get(_normPlaca(desig.placa))) || null;
      if (!veic && cond) veic = (cond.veiculo_id && veicPorId.get(cond.veiculo_id)) || veicPorPlaca.get(_normPlaca(cond.placa)) || null;
    } else if (cond) {
      secId = cond.secretaria_id;
      veic = (cond.veiculo_id && veicPorId.get(cond.veiculo_id)) || veicPorPlaca.get(_normPlaca(cond.placa)) || null;
    }
    if (secId == null) naoIdentificados++;
    total += km;
    const veicKey = veic ? 'v' + veic.id : (cond && cond.placa ? 'p' + _normPlaca(cond.placa) : null);
    somar(porSec, secId == null ? 'x' : secId, { secretaria_id: secId }, km, veicKey);
    const chaveV = veic ? 'v' + veic.id : (cond && cond.placa ? 'p' + _normPlaca(cond.placa) : 'x');
    somar(porVeic, chaveV, { veiculo: veic, placa: veic ? veic.placa : (cond && cond.placa) || '', secretaria_id: veic ? veic.secretaria_id : null }, km, null);
  });
  return { porSec, porVeic, total, abertos, naoIdentificados };
}

async function gerarRelatorioKmFrota() {
  const ini = document.getElementById('frota-km-ini').value, fim = document.getElementById('frota-km-fim').value;
  const aviso = document.getElementById('frota-km-aviso');
  const saida = document.getElementById('frota-km-resultado');
  aviso.classList.add('hidden');
  if (!ini || !fim || fim < ini) return Components.Toast.error('Informe um período válido');
  Components.Loading.show(saida);
  try {
    const [registros, base] = await Promise.all([listarTodosKM(), frotaBaseKm()]);
    if (registros && registros._erroBridge) {
      aviso.textContent = `Não foi possível ler os registros do Bora Lá (${registros._erroBridge}). O relatório pode estar incompleto.`;
      aviso.classList.remove('hidden');
    }
    const ag = agregarKmFrota(registros, base, ini, fim);
    ultimoRelatorioKm = { ag, base, ini, fim };
    renderizarRelatorioKmFrota();
  } catch (e) {
    console.error('Erro no relatório de KM da frota:', e);
    saida.innerHTML = '';
    Components.Toast.error(e.message || 'Erro ao gerar o relatório');
  }
}

function _fmtKm(n) { return Number(n || 0).toLocaleString('pt-BR'); }

function _linhasKmFrota() {
  const { ag, base } = ultimoRelatorioKm;
  const sigla = id => (base.secretarias || []).find(s => s.id === id)?.sigla || '';
  const sec = [...ag.porSec.values()].sort((a, b) => b.km - a.km)
    .map(o => ({ nome: o.secretaria_id == null ? 'Não identificada' : (sigla(o.secretaria_id) || '?'), km: o.km, registros: o.registros, veiculos: o.veiculos.size }));
  const vei = [...ag.porVeic.values()].sort((a, b) => b.km - a.km)
    .map(o => ({ placa: o.placa || 'Sem veículo', modelo: o.veiculo?.modelo || '', secretaria: o.secretaria_id == null ? '' : sigla(o.secretaria_id), km: o.km, registros: o.registros }));
  return { sec, vei };
}

function renderizarRelatorioKmFrota() {
  const saida = document.getElementById('frota-km-resultado');
  const { ag } = ultimoRelatorioKm;
  document.getElementById('frota-km-exportar').classList.toggle('hidden', !ag.porSec.size);
  if (!ag.porSec.size) {
    saida.innerHTML = '<div class="card p-6 text-sm text-slate-500 lg:col-span-2">Nenhum KM fechado neste período.</div>';
    return;
  }
  const { sec, vei } = _linhasKmFrota();
  const notas = [];
  if (ag.abertos) notas.push(`${ag.abertos} registro(s) sem KM final foram ignorados.`);
  if (ag.naoIdentificados) notas.push(`${ag.naoIdentificados} registro(s) sem condutor identificado ficaram em "Não identificada".`);
  const maxKm = Math.max(1, ...sec.map(o => o.km));
  const totDias = sec.reduce((a, o) => a + o.registros, 0);
  saida.innerHTML = `
    <div class="kpi-faixa lg:col-span-2" style="margin-bottom:0">
      <div><b class="sn-num">${_fmtKm(ag.total)}</b><span>km no período</span></div>
      <div><b class="sn-num">${sec.length}</b><span>secretaria${sec.length > 1 ? 's' : ''}</span></div>
      <div><b class="sn-num">${vei.length}</b><span>veículo${vei.length > 1 ? 's' : ''}</span></div>
      <div><b class="sn-num">${totDias}</b><span>dias com registro</span></div>
    </div>
    <div class="card p-4 sm:p-6">
      <h3 class="text-base font-semibold text-slate-900 mb-1">Por secretaria</h3>
      <p class="text-xs text-slate-500 mb-3">Total do período: <b>${_fmtKm(ag.total)} km</b></p>
      <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
        <thead><tr><th class="table-th">Secretaria</th><th class="table-th" style="min-width:7rem"></th><th class="table-th">KM</th><th class="table-th">Dias com registro</th><th class="table-th">Veículos</th></tr></thead>
        <tbody>${sec.map(o => `<tr><td class="table-td">${_frEsc(o.nome)}</td><td class="table-td"><span class="km-barra" aria-hidden="true"><i style="width:${Math.max(2, Math.round(o.km / maxKm * 100))}%"></i></span></td><td class="table-td">${_fmtKm(o.km)}</td><td class="table-td">${o.registros}</td><td class="table-td">${o.veiculos}</td></tr>`).join('')}</tbody>
      </table></div>
      ${notas.length ? `<p class="text-xs text-amber-700 mt-3">${notas.map(_frEsc).join('<br>')}</p>` : ''}
    </div>
    <div class="card p-4 sm:p-6">
      <h3 class="text-base font-semibold text-slate-900 mb-3">Por veículo</h3>
      <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
        <thead><tr><th class="table-th">Placa</th><th class="table-th">Modelo</th><th class="table-th">Secretaria</th><th class="table-th">KM</th><th class="table-th">Dias</th></tr></thead>
        <tbody>${vei.map(o => `<tr><td class="table-td">${_frEsc(o.placa)}</td><td class="table-td">${_frEsc(o.modelo)}</td><td class="table-td">${_frEsc(o.secretaria)}</td><td class="table-td">${_fmtKm(o.km)}</td><td class="table-td">${o.registros}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

function exportarKmFrotaXlsx() {
  if (typeof XLSX === 'undefined') return Components.Toast.error('Biblioteca de exportação não carregada');
  if (!ultimoRelatorioKm) return;
  const { sec, vei } = _linhasKmFrota();
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(sec.map(o => ({ 'Secretaria': o.nome, 'KM': o.km, 'Dias com registro': o.registros, 'Veículos': o.veiculos }))), 'Por secretaria');
  XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(vei.map(o => ({ 'Placa': o.placa, 'Modelo': o.modelo, 'Secretaria': o.secretaria, 'KM': o.km, 'Dias': o.registros }))), 'Por veículo');
  XLSX.writeFile(livro, `MarkCarro_KM_frota_${ultimoRelatorioKm.ini}_a_${ultimoRelatorioKm.fim}.xlsx`);
}

window.carregarGerenciarFrota = carregarGerenciarFrota;
window.mostrarAbaFrota = mostrarAbaFrota;
window.salvarDesignacaoForm = salvarDesignacaoForm;
window.cancelarDesignacaoLista = cancelarDesignacaoLista;
window.gerarRelatorioKmFrota = gerarRelatorioKmFrota;
window.exportarKmFrotaXlsx = exportarKmFrotaXlsx;
window.agregarKmFrota = agregarKmFrota;
