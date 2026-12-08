// ============================================================
// MARKCARRO - Etapa 13: Painel da frota (DVTI / secretaria gestora de frota e superadmin)
// ============================================================
// Layout: faixa de números no topo; à esquerda a lista de secretarias; à direita o detalhe
// da secretaria escolhida, com os cadastros SEPARADOS em abas (Veículos e Condutores) e a
// lista de designações de hoje. Cada veículo e cada condutor abre numa janela de edição.
// Quem pode editar o quê (as regras de verdade ficam no banco, sql/09):
//  - superadmin edita qualquer registro;
//  - o DVTI edita os veículos da frota que ele gere e os condutores da própria secretaria;
//  - Etapa 16: quem o superadmin marcar em "Permissões de gestão" cadastra, edita e move condutores entre secretarias
//    (sem poder sobre viagens de outras secretarias);
//  - condutores de OUTRAS secretarias só se o superadmin liberou esta permissão no cadastro
//    da secretaria gestora. Sem a permissão, a lista traz só nome, secretaria, veículo e situação.
// Nada de solicitações, viagens, solicitantes ou relatórios das secretarias.

let pfEstado = { gestao: false, fo: false, oficial: [], usuariosOficial: [], frota: [], condutores: [], secs: [], desig: [], coops: [], kmPorSec: null, kmTotal: null, kmAviso: '', condErro: '', hoje: '', sel: 'todas', aba: 'veiculos', busca: '', inativos: false };

function _pfNum(n) { return Number(n || 0).toLocaleString('pt-BR'); }
function _pfEsc(t) { return _frEsc(t); }

async function carregarPainelFrota() {
  const saida = document.getElementById('pf-conteudo');
  if (!saida) return;
  Components.Loading.show(saida);
  try {
    const hoje = diaBrasilia(0);
    const mesIni = hoje.slice(0, 8) + '01';
    const [frota, secs, desig, coops] = await Promise.all([listarFrotaGestao(), listarSecretariasDestino(), listarDesignacoes(), listarTodasCooperativas().catch(() => [])]);
    const gestao = await minhaGestaoCondutores();
    const fo = await minhaFrotaOficial();
    let oficial = [];
    let usuariosOficial = [];
    if (fo) { try { oficial = await listarFrotaOficial(); usuariosOficial = await listarUsuariosCarroOficial(); } catch (e) { console.error('Painel da frota - frota oficial:', e); } }
    let condutores = [], condErro = '';
    try { condutores = await listarCondutoresFrota(); }
    catch (e) { console.error('Painel da frota - condutores:', e); condErro = 'Não foi possível ler os condutores agora. Confira se o SQL 09 foi rodado no Supabase.'; }
    let kmPorSec = null, kmTotal = null, kmAviso = '';
    try {
      const [registros, base] = await Promise.all([listarTodosKM(), frotaBaseKm()]);
      if (registros && registros._erroBridge) kmAviso = 'Não foi possível ler os registros de KM agora. Os números de KM podem estar incompletos.';
      const ag = agregarKmFrota(registros, base, mesIni, hoje);
      kmPorSec = ag.porSec; kmTotal = ag.total;
    } catch (e) { console.error('Painel da frota - KM:', e); kmAviso = 'Não foi possível calcular o KM do mês agora.'; }
    const manterSel = pfEstado.sel, manterAba = pfEstado.aba;
    pfEstado = { gestao, fo, oficial, usuariosOficial, frota: frota || [], condutores: condutores || [], secs: secs || [], desig: desig || [], coops: coops || [], kmPorSec, kmTotal, kmAviso, condErro, hoje, mesIni, sel: manterSel, aba: manterAba, busca: pfEstado.busca, inativos: pfEstado.inativos };
    if (pfEstado.sel !== 'todas' && pfEstado.sel !== 'x' && !pfEstado.secs.some(s => String(s.id) === String(pfEstado.sel))) pfEstado.sel = 'todas';
    document.getElementById('pf-sub').textContent = `Frota central, dados de ${formatarDataBR(mesIni)} a ${formatarDataBR(hoje)}`;
    pfDesenhar();
  } catch (e) {
    console.error('Erro ao carregar o painel da frota:', e);
    saida.innerHTML = `<div class="card p-6 text-sm text-red-600">Não foi possível carregar o painel da frota.<br><span class="text-xs text-slate-500">${_pfEsc(e.message || '')}</span><br><button class="btn-outline text-xs py-1.5 px-2.5 mt-2" onclick="carregarPainelFrota()">Tentar de novo</button></div>`;
  }
}

// ---------- dados derivados ----------
function _pfSecId(v) { return v == null ? 'x' : String(v); }
function _pfContagens() {
  const m = new Map();
  const c = (id) => { if (!m.has(id)) m.set(id, { v: 0, c: 0, d: 0, km: 0 }); return m.get(id); };
  pfEstado.secs.forEach(s => c(String(s.id)));
  c('x');
  pfEstado.frota.filter(v => v.ativo).forEach(v => { c(_pfSecId(v.secretaria_id)).v++; });
  pfEstado.condutores.filter(x => x.ativo).forEach(x => { c(_pfSecId(x.secretaria_id)).c++; });
  _pfDesigAtivas().forEach(d => { c(String(d.destino_id)).d++; });
  if (pfEstado.kmPorSec) pfEstado.kmPorSec.forEach((o, k) => { c(String(k)).km += o.km; });
  return m;
}
function _pfDesigAtivas() {
  const h = pfEstado.hoje;
  return (pfEstado.desig || []).filter(d => !d.cancelada && d.data_inicio <= h && h <= d.data_fim);
}
function _pfRotuloSec(id) {
  if (id === 'todas') return 'Todas as secretarias';
  if (id === 'x') return 'Sem secretaria (frota central)';
  const s = pfEstado.secs.find(x => String(x.id) === String(id));
  return s ? `${s.sigla} - ${s.nome}` : ('Secretaria ' + id);
}
function _pfDoSel(lista) {
  const sel = pfEstado.sel;
  if (sel === 'todas') return lista;
  return lista.filter(x => _pfSecId(x.secretaria_id) === String(sel));
}
function _pfBate(txt) {
  const b = (pfEstado.busca || '').trim().toLowerCase();
  return !b || String(txt || '').toLowerCase().includes(b);
}

// ---------- desenho ----------
function pfDesenhar() {
  const saida = document.getElementById('pf-conteudo');
  if (!saida) return;
  const cont = _pfContagens();
  const totalV = pfEstado.frota.filter(v => v.ativo).length;
  const totalC = pfEstado.condutores.filter(x => x.ativo).length;
  const semSec = (cont.get('x') || {}).v || 0;
  const desigHoje = _pfDesigAtivas().length;
  const itens = [{ id: 'todas', rot: 'Todas', sub: `${totalV} veículos · ${totalC} condutores` }]
    .concat(pfEstado.secs.map(s => { const k = cont.get(String(s.id)) || { v: 0, c: 0 }; return { id: String(s.id), rot: s.sigla, sub: `${k.v} veículo${k.v === 1 ? '' : 's'} · ${k.c} condutor${k.c === 1 ? '' : 'es'}`, nome: s.nome }; }))
    .concat(semSec ? [{ id: 'x', rot: 'Sem secretaria', sub: `${semSec} veículo${semSec === 1 ? '' : 's'} a distribuir`, aviso: true }] : []);
  const lista = itens.map(i => `<button type="button" class="pf-sec${String(pfEstado.sel) === i.id ? ' on' : ''}" onclick="pfEscolherSec('${i.id}')" ${String(pfEstado.sel) === i.id ? 'aria-current="true"' : ''}>
      <span><b>${_pfEsc(i.rot)}</b><small>${_pfEsc(i.sub)}</small></span>${i.aviso ? '<i class="pf-pt" aria-hidden="true"></i>' : ''}</button>`).join('');
  const opcoes = itens.map(i => `<option value="${i.id}"${String(pfEstado.sel) === i.id ? ' selected' : ''}>${_pfEsc(i.rot)}${i.nome ? ' - ' + _pfEsc(i.nome) : ''} (${_pfEsc(i.sub)})</option>`).join('');

  saida.innerHTML = `
    <div class="kpi-faixa">
      <div><b class="sn-num">${_pfNum(totalV)}</b><span>veículos ativos</span></div>
      <div><b class="sn-num">${_pfNum(totalC)}</b><span>condutores ativos</span></div>
      <div><b class="sn-num">${_pfNum(desigHoje)}</b><span>designações hoje</span></div>
      <div><b class="sn-num">${pfEstado.kmTotal == null ? '–' : _pfNum(pfEstado.kmTotal)}</b><span>km no mês</span></div>
    </div>
    ${pfEstado.kmAviso ? `<p class="text-xs text-amber-700 mb-3">${_pfEsc(pfEstado.kmAviso)}</p>` : ''}
    <div class="pf-mestre">
      <aside class="pf-lista card" aria-label="Secretarias"><h3>Secretarias</h3>${lista}</aside>
      <div class="pf-sel-mobile"><label class="block text-sm font-medium text-slate-700 mb-1" for="pf-sec-sel">Secretaria</label><select id="pf-sec-sel" class="input-field" onchange="pfEscolherSec(this.value)">${opcoes}</select></div>
      <section class="pf-detalhe card" id="pf-detalhe" aria-live="polite"></section>
    </div>`;
  pfDesenharDetalhe();
}

function pfDesenharDetalhe() {
  const box = document.getElementById('pf-detalhe');
  if (!box) return;
  const sel = String(pfEstado.sel);
  const cont = _pfContagens().get(sel) || null;
  const nVeic = _pfDoSel(pfEstado.frota).filter(v => pfEstado.inativos || v.ativo).length;
  const nCond = _pfDoSel(pfEstado.condutores).filter(x => pfEstado.inativos || x.ativo).length;
  const nDes = (sel === 'todas' ? _pfDesigAtivas() : _pfDesigAtivas().filter(d => String(d.destino_id) === sel)).length;
  const kmTxt = sel === 'todas' ? (pfEstado.kmTotal == null ? '–' : _pfNum(pfEstado.kmTotal)) : (pfEstado.kmPorSec ? _pfNum(cont ? cont.km : 0) : '–');
  const aba = pfEstado.aba;
  const tab = (k, rot, n) => `<button type="button" role="tab" class="pf-aba${aba === k ? ' on' : ''}" aria-selected="${aba === k}" onclick="pfMostrarAba('${k}')">${rot} <span class="pf-n">${n}</span></button>`;
  const podeNovoVeic = true;
  const nOficial = (pfEstado.oficial || []).length;
  box.innerHTML = `
    <div class="pf-cab">
      <div><h3>${_pfEsc(_pfRotuloSec(pfEstado.sel))}</h3><p>KM no mês: <b>${kmTxt}</b> · designações hoje: <b>${nDes}</b></p></div>
      <div class="pf-cab-bts">
        ${aba === 'veiculos' && podeNovoVeic ? '<button type="button" class="btn-primary text-sm" onclick="pfAbrirVeiculo(null)">+ Novo veículo</button>' : ''}
        ${(aba === 'condutores' || aba === 'oficial') && usuarioAtual?.superadmin ? '<button type="button" class="btn-outline text-sm" onclick="pfAbrirPermissoes()">Permissões de gestão</button>' : ''}
        ${aba === 'condutores' ? `<button type="button" class="btn-primary text-sm" onclick="${pfEstado.gestao ? 'pfNovoCondutor()' : 'abrirGerenciarCondutores()'}">+ Novo condutor</button>` : ''}
      </div>
    </div>
    <div class="pf-abas" role="tablist">${tab('veiculos', 'Veículos', nVeic)}${tab('condutores', 'Condutores', nCond)}${tab('designacoes', 'Designações de hoje', nDes)}${pfEstado.fo ? tab('oficial', 'Frota oficial', nOficial) : ''}</div>
    ${aba === 'designacoes' ? '' : `<div class="pf-filtros">
      <input id="pf-busca" type="search" class="input-field" placeholder="${aba === 'condutores' ? 'Buscar nome do condutor' : 'Buscar placa ou modelo'}" value="${_pfEsc(pfEstado.busca)}" oninput="pfBuscar(this.value)" aria-label="Buscar">
      ${aba === 'oficial' ? '' : `<label class="pf-chk"><input type="checkbox" ${pfEstado.inativos ? 'checked' : ''} onchange="pfAlternarInativos(this.checked)"> Mostrar inativos</label>`}
    </div>`}
    <div id="pf-corpo"></div>`;
  pfDesenharCorpo();
}

function pfDesenharCorpo() {
  const corpo = document.getElementById('pf-corpo');
  if (!corpo) return;
  if (pfEstado.aba === 'veiculos') corpo.innerHTML = _pfHtmlVeiculos();
  else if (pfEstado.aba === 'condutores') corpo.innerHTML = _pfHtmlCondutores();
  else if (pfEstado.aba === 'oficial') corpo.innerHTML = foHtmlPainel();
  else corpo.innerHTML = _pfHtmlDesignacoes();
}

function _pfHtmlVeiculos() {
  const lista = _pfDoSel(pfEstado.frota).filter(v => (pfEstado.inativos || v.ativo) && _pfBate(`${v.placa} ${v.modelo}`));
  if (!lista.length) return `<p class="pf-vazio">${pfEstado.frota.length ? 'Nenhum veículo encontrado nesta seleção.' : 'Nenhum veículo cadastrado ainda.'}</p>`;
  const todas = String(pfEstado.sel) === 'todas';
  return `<div class="vc-grade">${lista.map(v => {
    const nomes = Array.isArray(v.condutor_nomes) ? v.condutor_nomes : [];
    return `<article class="vc-card${v.ativo ? '' : ' inativo'}">
      <div class="vc-topo"><div><div class="vc-placa">${_pfEsc(v.placa)}</div><div class="vc-mod">${_pfEsc(v.modelo || '')}</div></div>
        <span class="badge ${v.ativo ? 'badge-confirmada' : 'badge-cancelada'}">${v.ativo ? 'Ativo' : 'Inativo'}</span></div>
      <div class="vc-meta"><span>${_pfEsc(v.tipo || '')}${v.capacidade == null ? '' : ' · ' + _pfEsc(v.capacidade) + ' lugares'}</span>${v.cooperativa_nome ? `<span>${_pfEsc(v.cooperativa_nome)}</span>` : ''}
        ${todas ? (v.secretaria_id ? `<span>${_pfEsc(v.secretaria_sigla || '')}</span>` : '<span class="badge badge-pendente" style="white-space:nowrap">Sem secretaria</span>') : ''}</div>
      <div class="vc-cond"><small>${nomes.length > 1 ? 'Condutores' : 'Condutor'}</small>${nomes.length ? nomes.map(_pfEsc).join(', ') : '<span class="text-slate-500">Sem condutor</span>'}</div>
      <div class="vc-acoes"><button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="pfAbrirVeiculo(${v.id})">Editar</button><button class="btn-outline text-xs py-1.5 px-2.5" onclick="pfMoverVeiculo(${v.id})">Mover</button></div>
    </article>`; }).join('')}</div>`;
}

function _pfHtmlCondutores() {
  if (pfEstado.condErro) return `<p class="pf-vazio text-red-600">${_pfEsc(pfEstado.condErro)}</p>`;
  const todos = _pfDoSel(pfEstado.condutores);
  const lista = todos.filter(x => (pfEstado.inativos || x.ativo) && _pfBate(x.nome));
  const somenteConsulta = pfEstado.condutores.some(x => !x.editavel);
  const aviso = somenteConsulta ? `<p class="pf-aviso">Condutores marcados <b>Só consulta</b> são de outras secretarias. Para editá-los, peça ao superadmin liberar a permissão de gestão de condutores.</p>` : '';
  if (!lista.length) return aviso + `<p class="pf-vazio">${todos.length ? 'Nenhum condutor encontrado nesta seleção.' : 'Nenhum condutor nesta secretaria.'}</p>`;
  const todas = String(pfEstado.sel) === 'todas';
  return aviso + `<div class="vc-grade">${lista.map(x => {
    const cnhVenc = x.validade_cnh ? `CNH até ${formatarDataBR(x.validade_cnh)}` : '';
    return `<article class="vc-card${x.ativo ? '' : ' inativo'}">
      <div class="vc-topo"><div><div class="vc-placa" style="font-size:16px">${_pfEsc(x.nome)}</div><div class="vc-mod">${_pfEsc(x.categoria || 'Condutor')}${x.placa ? ' · ' + _pfEsc(x.placa) : ' · sem veículo'}</div></div>
        <span class="badge ${x.ativo ? 'badge-confirmada' : 'badge-cancelada'}">${x.ativo ? 'Ativo' : 'Inativo'}</span></div>
      <div class="vc-meta">${todas ? `<span>${_pfEsc(x.secretaria_sigla || '')}</span>` : ''}${x.editavel && x.telefone ? `<span>${_pfEsc(x.telefone)}</span>` : ''}${x.editavel && cnhVenc ? `<span>${_pfEsc(cnhVenc)}</span>` : ''}</div>
      ${x.designado_para ? `<div class="vc-cond"><small>Designado hoje</small>${_pfEsc(x.designado_para)} até ${formatarDataBR(x.designado_ate)}</div>` : ''}
      <div class="vc-acoes">${x.editavel ? `<button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="pfAbrirCondutor('${x.id}')">Editar</button>` : '<span class="pf-so-consulta">Só consulta</span>'}</div>
    </article>`; }).join('')}</div>`;
}

function _pfHtmlDesignacoes() {
  const sel = String(pfEstado.sel);
  const ativas = _pfDesigAtivas().filter(d => sel === 'todas' || String(d.destino_id) === sel || String(d.origem_id) === sel);
  return `<div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
    <thead><tr><th class="table-th">Condutor</th><th class="table-th">De</th><th class="table-th">Para</th><th class="table-th">Veículo</th><th class="table-th">Até</th></tr></thead>
    <tbody>${ativas.map(d => `<tr><td class="table-td">${_pfEsc(d.condutor_nome)}</td><td class="table-td">${_pfEsc(d.origem_sigla)}</td><td class="table-td">${_pfEsc(d.destino_sigla)}</td><td class="table-td">${_pfEsc(d.veiculo_placa || '–')}</td><td class="table-td">${formatarDataBR(d.data_fim)}</td></tr>`).join('') || '<tr><td class="table-td" colspan="5">Nenhuma designação ativa hoje.</td></tr>'}</tbody>
  </table></div><p class="text-xs text-slate-500 mt-3">Para designar um condutor a outra secretaria, use o botão <b>Designar condutor</b> no alto da tela.</p>`;
}

// ---------- navegação ----------
function pfEscolherSec(id) { pfEstado.sel = id; pfEstado.busca = ''; pfDesenhar(); }
function pfMostrarAba(a) { pfEstado.aba = a; pfEstado.busca = ''; pfDesenharDetalhe(); }
function pfBuscar(v) { pfEstado.busca = v; pfDesenharCorpo(); }
function pfAlternarInativos(v) { pfEstado.inativos = !!v; pfDesenharDetalhe(); }

// ---------- janela: veículo ----------
function _pfOpcoesSec(selecionada, comSem) {
  return (comSem ? `<option value="">Sem secretaria (ainda não distribuído)</option>` : '') + pfEstado.secs.map(s => `<option value="${s.id}"${String(selecionada) === String(s.id) ? ' selected' : ''}>${_pfEsc(s.sigla)} - ${_pfEsc(s.nome)}</option>`).join('');
}

function pfAbrirVeiculo(id) {
  const v = id ? pfEstado.frota.find(x => x.id === id) : null;
  if (id && !v) return;
  const secPadrao = v ? v.secretaria_id : (/^\d+$/.test(String(pfEstado.sel)) ? pfEstado.sel : '');
  const tipos = ['Carro', 'Van', 'Ônibus', 'Motocicleta'];
  const overlay = Components.Modal.show(`
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfv-placa">Placa</label><input id="pfv-placa" class="input-field" maxlength="10" value="${_pfEsc(v ? v.placa : '')}"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfv-modelo">Modelo</label><input id="pfv-modelo" class="input-field" value="${_pfEsc(v ? v.modelo || '' : '')}"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfv-tipo">Tipo</label><select id="pfv-tipo" class="input-field">${tipos.map(t => `<option${v && v.tipo === t ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfv-cap">Lugares</label><input id="pfv-cap" type="number" min="1" class="input-field" value="${v && v.capacidade != null ? v.capacidade : ''}"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfv-coop">Cooperativa</label><select id="pfv-coop" class="input-field"><option value="">Nenhuma</option>${(pfEstado.coops || []).filter(c => c.ativo !== false || (v && v.cooperativa_id === c.id)).map(c => `<option value="${c.id}"${v && v.cooperativa_id === c.id ? ' selected' : ''}>${_pfEsc(c.nome)}</option>`).join('')}</select></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfv-sec">Secretaria</label><select id="pfv-sec" class="input-field">${_pfOpcoesSec(secPadrao, true)}</select></div>
    </div>
    ${v ? `<label class="flex items-center gap-2 text-sm text-slate-700 mt-3"><input type="checkbox" id="pfv-ativo"${v.ativo ? ' checked' : ''}> Veículo ativo</label>` : ''}
    ${pfEstado.fo ? `<label class="flex items-center gap-2 text-sm text-slate-700 mt-2"><input type="checkbox" id="pfv-oficial"${(v && (pfEstado.oficial || []).some(o => v && o.id === v.id)) ? ' checked' : ''}> <b>Frota oficial</b> <span class="text-slate-500">(ficha, abastecimento, manutenção, documentos e multas)</span></label>` : ''}
    <p class="text-xs text-slate-500 mt-3">${v ? 'Trocar a secretaria só funciona se ela usa o tipo do veículo e se não há viagem futura marcada com o condutor dele. Os condutores ligados ao veículo ficam sem veículo.' : 'O veículo entra na frota central e vai para a secretaria escolhida.'}</p>`, {
    title: v ? `Editar veículo ${_pfEsc(v.placa)}` : 'Novo veículo', maxWidth: '36rem',
    footer: '<button type="button" id="pfv-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="pfv-salvar" class="btn-primary text-sm py-2 px-4">Salvar</button>'
  });
  overlay.querySelector('#pfv-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#pfv-salvar').onclick = async () => {
    const q = (s) => overlay.querySelector(s);
    const dados = {
      placa: q('#pfv-placa').value.trim(), modelo: q('#pfv-modelo').value.trim(), tipo: q('#pfv-tipo').value,
      capacidade: q('#pfv-cap').value, cooperativa_id: q('#pfv-coop').value || null,
      ativo: v ? q('#pfv-ativo').checked : true
    };
    const novaSec = q('#pfv-sec').value || null;
    if (!dados.placa) return Components.Toast.error('Informe a placa');
    if (!v) dados.secretaria_id = novaSec;
    const btn = q('#pfv-salvar'); btn.disabled = true;
    let idSalvo = v ? v.id : null;
    try {
      const r = await salvarVeiculo(v ? v.id : null, dados);
      if (!v) idSalvo = (r && typeof r === 'object') ? (r.id || r[0]) : r;
    } catch (e) { btn.disabled = false; return Components.Toast.error(e.message || 'Erro ao salvar o veículo', 6000); }
    const chkOf = q('#pfv-oficial');
    if (chkOf && idSalvo && chkOf.checked !== !!(v && (pfEstado.oficial || []).some(o => o.id === v.id))) {
      try { await definirFrotaOficial(idSalvo, chkOf.checked); }
      catch (e) { overlay.remove(); Components.Toast.error('Dados salvos, mas a marcação de frota oficial não mudou: ' + (e.message || 'erro'), 9000); return carregarPainelFrota(); }
    }
    if (v && String(novaSec || '') !== String(v.secretaria_id || '')) {
      try { await moverVeiculos([v.id], novaSec ? parseInt(novaSec, 10) : null); }
      catch (e) { overlay.remove(); Components.Toast.error('Dados salvos, mas o veículo não mudou de secretaria: ' + (e.message || 'erro ao mover'), 9000); return carregarPainelFrota(); }
    }
    overlay.remove();
    Components.Toast.success(v ? 'Veículo atualizado!' : 'Veículo cadastrado!');
    carregarPainelFrota();
  };
}

function pfMoverVeiculo(id) {
  const v = pfEstado.frota.find(x => x.id === id);
  if (!v) return;
  const overlay = Components.Modal.show(`
    <p class="text-sm text-slate-700 mb-3">Veículo: <span class="font-medium">${_pfEsc(v.placa)}</span> ${v.secretaria_sigla ? '(hoje em ' + _pfEsc(v.secretaria_sigla) + ')' : '(sem secretaria)'}</p>
    <label class="block text-sm font-medium text-slate-700 mb-1" for="pfm-dest">Enviar para</label>
    <select id="pfm-dest" class="input-field"><option value="">Sem secretaria (devolver ao DVTI)</option>${_pfOpcoesSec(v.secretaria_id, false)}</select>
    <p class="text-xs text-slate-500 mt-2">Só vai se a secretaria usar o tipo do veículo e se não houver viagem futura marcada com o condutor dele. Os condutores ligados ao veículo ficam sem veículo.</p>`, {
    title: 'Mover veículo',
    footer: '<button type="button" id="pfm-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="pfm-ok" class="btn-primary text-sm py-2 px-4">Mover</button>'
  });
  overlay.querySelector('#pfm-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#pfm-ok').onclick = async () => {
    const dest = overlay.querySelector('#pfm-dest').value;
    const btn = overlay.querySelector('#pfm-ok'); btn.disabled = true;
    try {
      const n = await moverVeiculos([v.id], dest ? parseInt(dest, 10) : null);
      overlay.remove();
      Components.Toast.success(n ? 'Veículo movido!' : 'Nada a mover: já estava nessa secretaria.');
      carregarPainelFrota();
    } catch (e) { btn.disabled = false; Components.Toast.error(e.message || 'Erro ao mover', 8000); }
  };
}

// ---------- janela: condutor ----------
function pfAbrirCondutor(id) {
  const x = pfEstado.condutores.find(c => c.id === id);
  if (!x) return;
  if (!x.editavel) return Components.Toast.error('Você não tem permissão para editar condutores desta secretaria.');
  const veiculos = pfEstado.frota.filter(v => String(v.secretaria_id) === String(x.secretaria_id) && (v.ativo || v.id === x.veiculo_id));
  const overlay = Components.Modal.show(`
    <p class="text-xs text-slate-500 mb-3">${_pfEsc(x.secretaria_sigla || '')}${x.email ? ' · ' + _pfEsc(x.email) : ''} <span class="text-slate-400">(o e-mail de acesso não muda por aqui)</span></p>
    ${pfEstado.gestao ? `<div class="mb-3"><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-sec">Secretaria</label><select id="pfc-sec" class="input-field">${pfEstado.secs.map(s => `<option value="${s.id}"${String(s.id) === String(x.secretaria_id) ? ' selected' : ''}>${_pfEsc(s.sigla || s.nome)} - ${_pfEsc(s.nome)}</option>`).join('')}</select><p id="pfc-sec-aviso" class="text-xs text-amber-700 mt-1 hidden">Ao mover, o condutor deixa de ter veículo. O sistema recusa a troca se houver viagem futura ou designação vigente.</p></div>` : ''}
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="sm:col-span-2"><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-nome">Nome</label><input id="pfc-nome" class="input-field" value="${_pfEsc(x.nome)}"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-tel">Telefone</label><input id="pfc-tel" class="input-field" inputmode="tel" value="${_pfEsc(x.telefone || '')}"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-cat">Categoria</label><select id="pfc-cat" class="input-field"><option${x.categoria === 'Motorista' ? ' selected' : ''}>Motorista</option><option${x.categoria === 'Motoboy' ? ' selected' : ''}>Motoboy</option></select></div>
      <div class="sm:col-span-2"><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-vei">Veículo</label><select id="pfc-vei" class="input-field"><option value="">Sem veículo</option>${veiculos.map(v => `<option value="${v.id}"${x.veiculo_id === v.id ? ' selected' : ''}>${_pfEsc(v.placa)} - ${_pfEsc(v.modelo || '')}${v.ativo ? '' : ' (inativo)'}</option>`).join('')}</select></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-cnh">CNH</label><input id="pfc-cnh" class="input-field" value="${_pfEsc(x.cnh || '')}"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfc-val">Validade da CNH</label><input id="pfc-val" type="date" class="input-field" value="${_pfEsc(x.validade_cnh || '')}"></div>
    </div>
    <label class="flex items-center gap-2 text-sm text-slate-700 mt-3"><input type="checkbox" id="pfc-ativo"${x.ativo ? ' checked' : ''}> Condutor ativo</label>
    <p class="text-xs text-slate-500 mt-2">O veículo precisa ser da mesma secretaria do condutor.</p>`, {
    title: `Editar condutor`, maxWidth: '36rem',
    footer: '<button type="button" id="pfc-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="pfc-salvar" class="btn-primary text-sm py-2 px-4">Salvar</button>'
  });
  overlay.querySelector('#pfc-cancelar').onclick = () => overlay.remove();
  const selSec = overlay.querySelector('#pfc-sec');
  if (selSec) selSec.onchange = () => {
    const muda = String(selSec.value) !== String(x.secretaria_id);
    overlay.querySelector('#pfc-sec-aviso').classList.toggle('hidden', !muda);
    const v = overlay.querySelector('#pfc-vei'); if (muda) v.value = ''; v.disabled = muda;
  };
  overlay.querySelector('#pfc-salvar').onclick = async () => {
    const q = (s) => overlay.querySelector(s);
    const dados = {
      nome: q('#pfc-nome').value.trim(), telefone: q('#pfc-tel').value.trim(), categoria: q('#pfc-cat').value,
      cnh: q('#pfc-cnh').value.trim(), validade_cnh: q('#pfc-val').value || null, ativo: q('#pfc-ativo').checked,
      veiculo_id: q('#pfc-vei').value ? parseInt(q('#pfc-vei').value, 10) : null
    };
    if (!dados.nome) return Components.Toast.error('Informe o nome do condutor');
    const btn = q('#pfc-salvar'); btn.disabled = true;
    try {
      const novaSec = selSec ? parseInt(selSec.value, 10) : null;
      const muda = novaSec != null && String(novaSec) !== String(x.secretaria_id);
      if (muda) dados.veiculo_id = null;
      await salvarCondutorFrota(x.id, dados);
      if (muda) await moverCondutor(x.id, novaSec);
      overlay.remove();
      Components.Toast.success(muda ? 'Condutor atualizado e movido de secretaria!' : 'Condutor atualizado!');
      carregarPainelFrota();
    } catch (e) { btn.disabled = false; Components.Toast.error(e.message || 'Erro ao salvar o condutor', 7000); }
  };
}

// ---------- Etapa 16: cadastrar condutor em qualquer secretaria (só quem tem a permissão especial) ----------
function pfNovoCondutor() {
  if (!pfEstado.gestao) return abrirGerenciarCondutores();
  const pre = (pfEstado.sel !== 'todas' && pfEstado.sel !== 'x') ? String(pfEstado.sel) : String(usuarioAtual?.secretaria?.id || '');
  const overlay = Components.Modal.show(`
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="sm:col-span-2"><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-sec">Secretaria do condutor</label><select id="pfn-sec" class="input-field">${pfEstado.secs.map(s => `<option value="${s.id}"${String(s.id) === pre ? ' selected' : ''}>${_pfEsc(s.sigla || s.nome)} - ${_pfEsc(s.nome)}</option>`).join('')}</select></div>
      <div class="sm:col-span-2"><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-nome">Nome</label><input id="pfn-nome" class="input-field"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-email">E-mail de acesso</label><input id="pfn-email" type="email" class="input-field" autocomplete="off"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-senha">Senha inicial</label><input id="pfn-senha" type="password" class="input-field" autocomplete="new-password"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-tel">Telefone</label><input id="pfn-tel" class="input-field" inputmode="tel"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-cat">Categoria</label><select id="pfn-cat" class="input-field"><option>Motorista</option><option>Motoboy</option></select></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-cnh">CNH</label><input id="pfn-cnh" class="input-field"></div>
      <div><label class="block text-sm font-medium text-slate-700 mb-1" for="pfn-val">Validade da CNH</label><input id="pfn-val" type="date" class="input-field"></div>
    </div>
    <p class="text-xs text-slate-500 mt-3">O veículo é ligado depois, na edição do condutor. Quem cadastra aqui não atribui viagens fora da própria secretaria.</p>`, {
    title: 'Novo condutor', maxWidth: '36rem',
    footer: '<button type="button" id="pfn-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="pfn-salvar" class="btn-primary text-sm py-2 px-4">Cadastrar</button>'
  });
  overlay.querySelector('#pfn-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#pfn-salvar').onclick = async () => {
    const q = (s) => overlay.querySelector(s);
    const d = { nome: q('#pfn-nome').value.trim(), email: q('#pfn-email').value.trim().toLowerCase(), senha: q('#pfn-senha').value, telefone: q('#pfn-tel').value.trim(), categoria: q('#pfn-cat').value, cnh: q('#pfn-cnh').value.trim(), validade_cnh: q('#pfn-val').value || null, secretaria_id: parseInt(q('#pfn-sec').value, 10) };
    if (!d.nome) return Components.Toast.error('Informe o nome do condutor');
    if (!d.email || !d.email.includes('@')) return Components.Toast.error('Informe um e-mail válido');
    if (!d.senha || d.senha.length < 6) return Components.Toast.error('A senha inicial precisa de ao menos 6 caracteres');
    if (!d.secretaria_id) return Components.Toast.error('Escolha a secretaria');
    const btn = q('#pfn-salvar'); btn.disabled = true;
    try {
      const { user } = await criarUsuarioComoAdmin(d.email, d.senha, { tipo: 'condutor', nome: d.nome, secretaria_id: d.secretaria_id });
      await adminUpsertPerfil(user.id, { tipo: 'condutor', email: d.email, nome: d.nome, telefone: d.telefone || null, categoria: d.categoria, cnh: d.cnh || null, validade_cnh: d.validade_cnh, secretaria_id: d.secretaria_id });
      try { await adminConfirmarEmail(user.id); } catch (e) { console.error('Confirmar e-mail (não bloqueia):', e); }
      overlay.remove();
      Components.Toast.success('Condutor cadastrado!');
      carregarPainelFrota();
    } catch (e) { btn.disabled = false; Components.Toast.error(e.message || 'Erro ao cadastrar o condutor', 7000); }
  };
}

// ---------- Etapa 16: o superadmin concede a permissão, usuário por usuário ----------
async function pfAbrirPermissoes() {
  if (!usuarioAtual?.superadmin) return Components.Toast.error('Apenas o superadmin altera permissões.');
  let lista = [], listaFo = null;
  try { lista = await listarGestaoCondutores(); } catch (e) { return Components.Toast.error(e.message || 'Não foi possível ler a lista agora. Confira se o SQL 10 foi rodado.', 7000); }
  try { listaFo = await listarGestaoFrotaOficial(); } catch (e) { listaFo = null; }
  const temFo = (id) => !!(listaFo || []).find(u => u.id === id && u.tem);
  const linhas = lista.map(u => `<div class="py-2 border-b border-slate-100 text-sm"><div><b>${_pfEsc(u.nome || u.email)}</b> <span class="text-slate-500">${_pfEsc(u.secretaria_sigla || '')} · ${_pfEsc(u.email || '')}</span></div>
      <label class="flex items-center gap-2 mt-1"><input type="checkbox" data-uid="${_pfEsc(u.id)}" data-tipo="cond"${u.tem ? ' checked' : ''}> Condutores entre secretarias</label>
      ${listaFo ? `<label class="flex items-center gap-2 mt-1"><input type="checkbox" data-uid="${_pfEsc(u.id)}" data-tipo="fo"${temFo(u.id) ? ' checked' : ''}> Frota oficial (abastecimento, manutenção, documentos e multas)</label>` : ''}</div>`).join('');
  const overlay = Components.Modal.show(`
    <p class="text-sm text-slate-600 mb-3"><b>Condutores entre secretarias:</b> cadastrar, editar e mover condutores, sem poder sobre viagens de outras secretarias.<br><b>Frota oficial:</b> controle dos carros oficiais (veículos marcados como oficiais).</p>
    ${listaFo ? '' : '<p class="pf-aviso">A permissão de Frota oficial só aparece depois de rodar o SQL 12 no Supabase.</p>'}
    ${linhas || '<p class="pf-vazio">Nenhum Admin de secretaria gestora de frota encontrado.</p>'}`, {
    title: 'Permissões de gestão', maxWidth: '36rem',
    footer: '<button type="button" id="pfp-fechar" class="btn-primary text-sm py-2 px-4">Fechar</button>'
  });
  overlay.querySelector('#pfp-fechar').onclick = () => { overlay.remove(); carregarPainelFrota(); };
  overlay.querySelectorAll('input[data-uid]').forEach(cb => {
    cb.onchange = async () => {
      cb.disabled = true;
      try { await (cb.dataset.tipo === 'fo' ? definirGestaoFrotaOficial : definirGestaoCondutores)(cb.dataset.uid, cb.checked); Components.Toast.success(cb.checked ? 'Permissão concedida.' : 'Permissão retirada.'); }
      catch (e) { cb.checked = !cb.checked; Components.Toast.error(e.message || 'Não foi possível alterar', 7000); }
      cb.disabled = false;
    };
  });
}

window.carregarPainelFrota = carregarPainelFrota;
window.pfNovoCondutor = pfNovoCondutor;
window.pfAbrirPermissoes = pfAbrirPermissoes;
window.pfEscolherSec = pfEscolherSec;
window.pfMostrarAba = pfMostrarAba;
window.pfBuscar = pfBuscar;
window.pfAlternarInativos = pfAlternarInativos;
window.pfAbrirVeiculo = pfAbrirVeiculo;
window.pfMoverVeiculo = pfMoverVeiculo;
window.pfAbrirCondutor = pfAbrirCondutor;
