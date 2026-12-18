// ============================================================
// MARKCARRO - Página: Central de Relatórios (Admin/Gestor)
// ============================================================
// PEDIDO DO USUÁRIO: "tela para geração de relatórios diversos... use e
// cruze os dados possíveis de geração de relatórios, todos com filtros" -
// esboço aprovado (Opção B: abas no topo). Cada aba é um relatório que
// cruza dados já existentes no app (solicitações, condutores, KM,
// unidades, cooperativas) - nenhuma tabela/coluna nova no banco, tudo
// calculado aqui em cima dos mesmos dados que Dashboard/Gerenciar já usam.
//
// Um único conjunto de dados é carregado (carregarRelatorios) e cada aba
// só recalcula/filtra em cima dele - trocar de aba ou de filtro não
// busca nada de novo no Supabase.

let cacheSolicitacoesRel = [];
let cacheCondutoresRel = [];
let cacheKmRel = [];
let cacheUnidadesRel = [];
let cacheCooperativasRel = [];
let _relatorioAtivo = 'painel';
let _relatorioAtual = { titulo: '', colunas: [], linhas: [] }; // usado pelos exports Excel/PDF
let _relatoriosCarregados = false;

const _CORES_STATUS_REL = {
  'Pendente': '#F5A623',
  'Em Análise': '#044AAA',
  'Confirmada': '#46BE6B',
  'Cancelada': '#D85736',
  'Ocupado': '#94A3B8',
  'Desprezado': '#64748B'
};
const _ORDEM_STATUS_REL = ['Pendente', 'Em Análise', 'Confirmada', 'Ocupado', 'Cancelada', 'Desprezado'];
const _PALETA_REL = ['#044AAA', '#46BE6B', '#D85736', '#FF914D', '#1D5C63', '#FFDE59', '#B8452A', '#37A057'];

// ------------------------------------------------------------
// Carregamento
// ------------------------------------------------------------
async function carregarRelatorios(forcarAtualizacao = false) {
  if (forcarAtualizacao) _cacheCompRel = { chave: '', lista: null };
  if (!forcarAtualizacao && _relatoriosCarregados) return;
  try {
    const [solicitacoes, condutores, km, unidades, cooperativas] = await Promise.all([
      buscarTodasSolicitacoes(),
      listarCondutores(),
      listarTodosKM().catch(() => []),
      listarTodasUnidades().catch(() => []),
      listarTodasCooperativas().catch(() => [])
    ]);
    cacheSolicitacoesRel = solicitacoes || [];
    cacheCondutoresRel = condutores || [];
    // Registros de KM "não vinculados" (motorista do Bora Lá ainda sem
    // condutor do MarkCarro associado - ver pages/gerenciar-km.js) não têm
    // como ser cruzados com cooperativa/placa daqui, então ficam de fora
    // deste relatório (continuam aparecendo normalmente em Gerenciar KM).
    cacheKmRel = (km || []).filter(r => !r._nao_vinculado);
    cacheUnidadesRel = unidades || [];
    cacheCooperativasRel = cooperativas || [];
    _relatoriosCarregados = true;
    _temComparacaoRel = await temComparacaoSecretarias().catch(() => false);
    { const tabC = document.getElementById('rel-tab-comparar'); if (tabC) tabC.style.display = _temComparacaoRel ? '' : 'none'; }
    if (!_temComparacaoRel && _relatorioAtivo === 'comparar') _relatorioAtivo = 'painel';

    _preencherFiltrosRel();
    selecionarRelatorio(_relatorioAtivo);
  } catch (e) {
    console.error('Erro ao carregar Relatórios:', e);
    Components.Toast.error('Erro ao carregar dados para os relatórios');
  }
}

// ------------------------------------------------------------
// Helpers de dados
// ------------------------------------------------------------
// PEDIDO DO USUÁRIO: filtros Mês e Ano antes de Período - têm prioridade
// sobre o Período (que fica desabilitado). Só Mês = mês do ano atual.
let _relMesAno = { mes: '', ano: '' };

function _dentroDoMesAnoRel(dataStr, mes, ano) {
  const t = String(dataStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}/.test(t)) return false;
  const anoEf = ano || (mes ? String(new Date().getFullYear()) : '');
  if (anoEf && t.slice(0, 4) !== anoEf) return false;
  if (mes && t.slice(5, 7) !== mes) return false;
  return true;
}

function _dentroDoPeriodoRel(dataStr, dias) {
  if (_relMesAno.mes || _relMesAno.ano) return _dentroDoMesAnoRel(dataStr, _relMesAno.mes, _relMesAno.ano);
  if (dias === 0) return true;
  if (!dataStr) return false;
  const hoje = new Date();
  hoje.setHours(23, 59, 59, 999);
  const d = new Date(dataStr);
  const diffDias = (hoje - d) / (1000 * 60 * 60 * 24);
  return diffDias >= 0 && diffDias <= dias;
}

function _diasEntreRel(dataIni, dataFim) {
  const a = new Date(dataIni), b = new Date(dataFim);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
  return (b - a) / (1000 * 60 * 60 * 24);
}

function _pctRel(parte, total) {
  return total > 0 ? Math.round((parte / total) * 100) : 0;
}

function _condutorPorEmailRel(email) {
  return cacheCondutoresRel.find(c => (c.email || '').toLowerCase() === (email || '').toLowerCase());
}

function _cooperativaPorIdRel(id) {
  if (id == null) return null;
  return cacheCooperativasRel.find(c => Number(c.id) === Number(id));
}

function _nomeCondutorRel(email) {
  return _condutorPorEmailRel(email)?.nome || email || '—';
}

function _situacaoCnhRel(validade) {
  if (!validade) return 'Não informada';
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const venc = new Date(validade + 'T00:00');
  const diasParaVencer = (venc - hoje) / (1000 * 60 * 60 * 24);
  if (diasParaVencer < 0) return 'Vencida';
  if (diasParaVencer <= 30) return 'Vence em breve';
  return 'OK';
}
const _CORES_SITUACAO_CNH_REL = { 'OK': '#46BE6B', 'Vence em breve': '#FF914D', 'Vencida': '#D85736', 'Não informada': '#94A3B8' };

// ------------------------------------------------------------
// Catálogo dos relatórios - cada um declara os campos de filtro que usa
// (ver _FILTROS_REL, abaixo, pra que existe cada um) e uma função que
// recebe os valores atuais dos filtros e devolve { kpis, colunas, linhas,
// grafico }.
// ------------------------------------------------------------
const _FILTROS_REL = ['mes', 'ano', 'periodo', 'unidade', 'setor', 'status', 'tipoViagem', 'condutor', 'veiculo', 'cooperativa', 'ajustado', 'categoria', 'situacaoCnh'];

const RELATORIOS_REL = {
  painel: {
    label: 'Painel analítico', icone: '📊', especial: true,
    titulo: 'Painel analítico', subtitulo: '', filtros: []
  },
  comparar: {
    label: 'Comparar secretarias', icone: '⚖️', especial: true,
    titulo: 'Comparar secretarias', subtitulo: '', filtros: []
  },
  viagens: {
    label: 'Viagens', icone: '🚌',
    titulo: 'Viagens / Solicitações',
    subtitulo: 'Cruza data da viagem, status, unidade, setor, tipo de viagem e condutor.',
    filtros: ['periodo', 'status', 'unidade', 'setor', 'tipoViagem', 'condutor'],
    calcular: _calcularRelViagens
  },
  funil: {
    label: 'Funil de Status', icone: '🔻',
    titulo: 'Funil de Status',
    subtitulo: 'Distribuição das solicitações por status e tempo médio até a decisão (aprovação/cancelamento), por período/unidade/setor.',
    filtros: ['periodo', 'unidade', 'setor'],
    calcular: _calcularRelFunil
  },
  km: {
    label: 'KM Rodado', icone: '🛣️',
    titulo: 'KM Rodado',
    subtitulo: 'Registros de KM (Bora Lá + legado) por condutor, veículo, cooperativa e período.',
    filtros: ['periodo', 'condutor', 'veiculo', 'cooperativa', 'ajustado'],
    calcular: _calcularRelKm
  },
  condutores: {
    label: 'Condutores / CNH', icone: '🪪',
    titulo: 'Condutores / CNH',
    subtitulo: 'Condutores ativos por cooperativa e categoria, com situação da CNH (mostra apenas condutores ativos).',
    filtros: ['cooperativa', 'categoria', 'situacaoCnh'],
    calcular: _calcularRelCondutores
  },
  unidades: {
    label: 'Unidades / Setores', icone: '🏫',
    titulo: 'Unidades / Setores',
    subtitulo: 'Viagens solicitadas, pessoas atendidas e cancelamentos por unidade e setor, no período.',
    filtros: ['periodo', 'unidade', 'setor'],
    calcular: _calcularRelUnidades
  },
  cooperativas: {
    label: 'Cooperativas', icone: '🤝',
    titulo: 'Cooperativas',
    subtitulo: 'Condutores, KM rodado e viagens atendidas por cooperativa, no período.',
    filtros: ['periodo', 'cooperativa'],
    calcular: _calcularRelCooperativas
  },
  motoboy: {
    label: 'Motoboy', icone: '🏍️',
    titulo: 'Motoboy - Documentos',
    subtitulo: 'Entregas de Motoboy (documentos), por período, unidade, setor e status.',
    filtros: ['periodo', 'status', 'unidade', 'setor'],
    calcular: _calcularRelMotoboy
  },
};

// Mês/Ano aparecem em todo relatório que tem Período.
Object.values(RELATORIOS_REL).forEach(r => { if (r.filtros.includes('periodo')) r.filtros.unshift('mes', 'ano'); });

// ------------------------------------------------------------
// Filtros (preenchimento dos <select>)
// ------------------------------------------------------------
function _preencherFiltrosRel() {
  const selAno = document.getElementById('rel-filtro-ano');
  if (selAno) {
    const anoAtual = selAno.value;
    const anos = new Set();
    cacheSolicitacoesRel.forEach(s => { const a = String(s.data_viagem || '').slice(0, 4); if (/^\d{4}$/.test(a)) anos.add(a); });
    (typeof cacheKmRel !== 'undefined' ? cacheKmRel : []).forEach(r => { const a = String(r.data || '').slice(0, 4); if (/^\d{4}$/.test(a)) anos.add(a); });
    const lista = [...anos].sort().reverse();
    selAno.innerHTML = '<option value="">Todos</option>' + lista.map(a => `<option value="${escHtml(a)}">${escHtml(a)}</option>`).join('');
    if (lista.includes(anoAtual)) selAno.value = anoAtual;
  }

  const selUnidadePainel = document.getElementById('rp-unidade');
  if (selUnidadePainel) {
    const atual = selUnidadePainel.value;
    const nomes = (cacheUnidadesRel && cacheUnidadesRel.length)
      ? cacheUnidadesRel.map(u => u.nome) : cacheSolicitacoesRel.map(s => s.unidade);
    const lista = [...new Set(nomes.filter(Boolean))].sort();
    selUnidadePainel.innerHTML = '<option value="">Todas as unidades</option>' + lista.map(u => `<option value="${_escRel(u)}">${_escRel(u)}</option>`).join('');
    if (lista.includes(atual)) selUnidadePainel.value = atual;
  }

  const selUnidade = document.getElementById('rel-filtro-unidade');
  if (selUnidade) {
    const unidades = (cacheUnidadesRel && cacheUnidadesRel.length)
      ? cacheUnidadesRel.map(u => u.nome).sort()
      : [...new Set(cacheSolicitacoesRel.map(s => s.unidade).filter(Boolean))].sort();
    selUnidade.innerHTML = '<option value="">Todas</option>' + unidades.map(u => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('');
  }

  const selSetor = document.getElementById('rel-filtro-setor');
  if (selSetor) {
    const setores = [...new Set(cacheSolicitacoesRel.map(s => s.setor).filter(Boolean))].sort();
    selSetor.innerHTML = '<option value="">Todos</option>' + setores.map(s => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');
  }

  const selTipo = document.getElementById('rel-filtro-tipo-viagem');
  if (selTipo) {
    const tipos = [...new Set(cacheSolicitacoesRel.map(s => s.tipo_viagem || 'Comum'))].sort();
    selTipo.innerHTML = '<option value="">Todos</option>' + tipos.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('');
  }

  const selCondutor = document.getElementById('rel-filtro-condutor');
  if (selCondutor) {
    const ordenados = cacheCondutoresRel.slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    selCondutor.innerHTML = '<option value="">Todos</option>' + ordenados.map(c => `<option value="${escHtml(c.email)}">${escHtml(c.nome)}</option>`).join('');
  }

  const selVeiculo = document.getElementById('rel-filtro-veiculo');
  if (selVeiculo) {
    const placas = [...new Set(cacheCondutoresRel.map(c => c.placa).filter(Boolean))].sort();
    selVeiculo.innerHTML = '<option value="">Todos</option>' + placas.map(p => `<option value="${escHtml(p)}">${escHtml(p)}</option>`).join('');
  }

  const selCoop = document.getElementById('rel-filtro-cooperativa');
  if (selCoop) {
    const ordenadas = cacheCooperativasRel.slice().sort((a, b) => (a.nome || '').localeCompare(b.nome || ''));
    selCoop.innerHTML = '<option value="">Todas</option>' + ordenadas.map(c => `<option value="${c.id}">${escHtml(c.nome)}</option>`).join('');
  }
}

function _lerFiltrosRel() {
  _relMesAno = {
    mes: document.getElementById('rel-filtro-mes')?.value || '',
    ano: document.getElementById('rel-filtro-ano')?.value || ''
  };
  const _selPer = document.getElementById('rel-filtro-periodo');
  if (_selPer) _selPer.disabled = !!(_relMesAno.mes || _relMesAno.ano);
  return {
    periodoDias: Number(document.getElementById('rel-filtro-periodo')?.value ?? 0),
    unidade: document.getElementById('rel-filtro-unidade')?.value || '',
    setor: document.getElementById('rel-filtro-setor')?.value || '',
    status: document.getElementById('rel-filtro-status')?.value || '',
    tipoViagem: document.getElementById('rel-filtro-tipo-viagem')?.value || '',
    condutorEmail: document.getElementById('rel-filtro-condutor')?.value || '',
    placa: document.getElementById('rel-filtro-veiculo')?.value || '',
    cooperativaId: document.getElementById('rel-filtro-cooperativa')?.value || '',
    ajustado: document.getElementById('rel-filtro-ajustado')?.value || '',
    categoria: document.getElementById('rel-filtro-categoria')?.value || '',
    situacaoCnh: document.getElementById('rel-filtro-situacao-cnh')?.value || '',
  };
}

// ------------------------------------------------------------
// Troca de aba
// ------------------------------------------------------------
function selecionarRelatorio(chave) {
  if (!RELATORIOS_REL[chave]) return;
  _relatorioAtivo = chave;
  const def = RELATORIOS_REL[chave], especial = !!def.especial;

  document.querySelectorAll('#rel-tabs .rv-aba').forEach(btn => {
    const on = btn.dataset.relatorio === chave;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });

  _FILTROS_REL.forEach(f => {
    const wrap = document.getElementById(`rel-filtro-wrap-${f}`);
    if (wrap) wrap.classList.toggle('hidden', especial || !def.filtros.includes(f));
  });
  document.getElementById('rp-wrap-periodo')?.classList.toggle('hidden', !especial);
  document.getElementById('rp-wrap-unidade')?.classList.toggle('hidden', chave !== 'painel');
  document.getElementById('rp-wrap-metrica')?.classList.toggle('hidden', chave !== 'comparar');
  document.getElementById('rel-btn-limpar')?.classList.toggle('hidden', especial);

  document.getElementById('rel-titulo').textContent = def.titulo;
  document.getElementById('rel-subtitulo').textContent = def.subtitulo || '';
  aplicarFiltrosRelatorio();
}

function aplicarFiltrosRelatorio() {
  try {
    if (_relatorioAtivo === 'painel') return _renderPainelRel();
    if (_relatorioAtivo === 'comparar') return _renderCompararRel();
    const filtros = _lerFiltrosRel();
    _renderizarRelatorio(RELATORIOS_REL[_relatorioAtivo].calcular(filtros));
  } catch (e) {
    console.error('Erro ao montar o relatório:', e);
    _rvDesenhar({ kpis: [], graficos: [], colunas: [], linhas: [], vazio: 'Não foi possível montar este relatório agora. Toque em Atualizar para tentar de novo.' });
  }
}

function limparFiltrosRelatorio() {
  ['rel-filtro-periodo'].forEach(id => { const el = document.getElementById(id); if (el) el.value = '0'; });
  ['rel-filtro-mes', 'rel-filtro-ano'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  ['rel-filtro-unidade', 'rel-filtro-setor', 'rel-filtro-status', 'rel-filtro-tipo-viagem', 'rel-filtro-condutor', 'rel-filtro-veiculo', 'rel-filtro-cooperativa', 'rel-filtro-ajustado', 'rel-filtro-categoria', 'rel-filtro-situacao-cnh']
    .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  aplicarFiltrosRelatorio();
}

// ------------------------------------------------------------
// Cálculo de cada relatório
// ------------------------------------------------------------
function _calcularRelViagens(f) {
  let dados = cacheSolicitacoesRel.filter(s => _dentroDoPeriodoRel(s.data_viagem, f.periodoDias));
  if (f.status) dados = dados.filter(s => (s.status || 'Pendente') === f.status);
  if (f.unidade) dados = dados.filter(s => s.unidade === f.unidade);
  if (f.setor) dados = dados.filter(s => s.setor === f.setor);
  if (f.tipoViagem) dados = dados.filter(s => (s.tipo_viagem || 'Comum') === f.tipoViagem);
  if (f.condutorEmail) dados = dados.filter(s => s.condutor_ida === f.condutorEmail || s.condutor_volta === f.condutorEmail);

  const total = dados.length;
  const pessoas = dados.reduce((soma, s) => soma + (Number(s.qtd_pessoas) || 0), 0);
  const canceladas = dados.filter(s => ['Cancelada', 'Desprezado'].includes(s.status)).length;
  const diffs = dados.map(s => _diasEntreRel(s.data_solicitacao, s.data_viagem)).filter(d => d != null && d >= 0);
  const mediaAntecedencia = diffs.length ? (diffs.reduce((a, b) => a + b, 0) / diffs.length) : null;

  const contagemStatus = {};
  dados.forEach(s => { const st = s.status || 'Pendente'; contagemStatus[st] = (contagemStatus[st] || 0) + 1; });
  const statusPresentes = _ORDEM_STATUS_REL.filter(st => contagemStatus[st]);

  const linhas = dados
    .slice()
    .sort((a, b) => (b.data_viagem || '').localeCompare(a.data_viagem || ''))
    .map(s => [
      formatarDataBR(s.data_viagem),
      s.unidade || '—',
      s.setor || '—',
      s.destino || '—',
      _nomeCondutorRel(s.condutor_ida) || '—',
      s.status || 'Pendente',
    ]);

  return {
    kpis: [
      [String(total), 'Viagens no período'],
      [String(pessoas), 'Pessoas transportadas'],
      [`${_pctRel(canceladas, total)}%`, 'Taxa de cancelamento'],
      [mediaAntecedencia != null ? `${mediaAntecedencia.toFixed(1)} dias` : '—', 'Antecedência média da solicitação'],
    ],
    colunas: ['Data viagem', 'Unidade', 'Setor', 'Destino', 'Condutor', 'Status'],
    linhas,
    linhaClasseStatusCol: 5,
    grafico: {
      tipo: 'bar',
      labels: statusPresentes,
      valores: statusPresentes.map(st => contagemStatus[st]),
      cores: statusPresentes.map(st => _CORES_STATUS_REL[st] || '#94A3B8'),
      titulo: 'Viagens por status'
    }
  };
}

function _calcularRelFunil(f) {
  let dados = cacheSolicitacoesRel.filter(s => _dentroDoPeriodoRel(s.data_viagem, f.periodoDias));
  if (f.unidade) dados = dados.filter(s => s.unidade === f.unidade);
  if (f.setor) dados = dados.filter(s => s.setor === f.setor);

  const total = dados.length;
  const aprovadas = dados.filter(s => ['Confirmada', 'Ocupado'].includes(s.status)).length;
  const canceladas = dados.filter(s => s.status === 'Cancelada').length;
  const desprezadas = dados.filter(s => s.status === 'Desprezado').length;

  const diffsDecisao = dados
    .filter(s => s.data_solicitacao && s.data_cancel_confirm)
    .map(s => _diasEntreRel(s.data_solicitacao, s.data_cancel_confirm))
    .filter(d => d != null && d >= 0);
  const mediaDecisao = diffsDecisao.length ? (diffsDecisao.reduce((a, b) => a + b, 0) / diffsDecisao.length) : null;

  const contagemStatus = {};
  dados.forEach(s => { const st = s.status || 'Pendente'; contagemStatus[st] = (contagemStatus[st] || 0) + 1; });
  const statusPresentes = _ORDEM_STATUS_REL.filter(st => contagemStatus[st]);

  const linhas = statusPresentes.map(st => [st, String(contagemStatus[st]), `${_pctRel(contagemStatus[st], total)}%`]);

  return {
    kpis: [
      [String(total), 'Total no período'],
      [`${_pctRel(aprovadas, total)}%`, 'Confirmada / Ocupado'],
      [`${_pctRel(canceladas, total)}%`, 'Cancelada'],
      [mediaDecisao != null ? `${mediaDecisao.toFixed(1)} dias` : '—', 'Tempo médio até a decisão'],
    ],
    colunas: ['Status', 'Quantidade', '% do total'],
    linhas,
    grafico: {
      tipo: 'bar',
      labels: statusPresentes,
      valores: statusPresentes.map(st => contagemStatus[st]),
      cores: statusPresentes.map(st => _CORES_STATUS_REL[st] || '#94A3B8'),
      titulo: 'Solicitações por status'
    }
  };
}

function _calcularRelKm(f) {
  let dados = cacheKmRel.filter(r => _dentroDoPeriodoRel(r.data, f.periodoDias));
  if (f.condutorEmail) dados = dados.filter(r => (r.email_condutor || '').toLowerCase() === f.condutorEmail.toLowerCase());
  if (f.placa) dados = dados.filter(r => _condutorPorEmailRel(r.email_condutor)?.placa === f.placa);
  if (f.cooperativaId) dados = dados.filter(r => Number(_condutorPorEmailRel(r.email_condutor)?.cooperativa_id) === Number(f.cooperativaId));
  if (f.ajustado === 'sim') dados = dados.filter(r => !!r.ajustado);
  if (f.ajustado === 'nao') dados = dados.filter(r => !r.ajustado);

  const completos = dados.filter(r => r.km_final != null && r.km_final !== '' && r.km_inicial != null);
  const porCondutor = {};
  completos.forEach(r => {
    const km = Number(r.km_final) - Number(r.km_inicial);
    if (!porCondutor[r.email_condutor]) porCondutor[r.email_condutor] = { km: 0, registros: 0 };
    porCondutor[r.email_condutor].km += km;
    porCondutor[r.email_condutor].registros += 1;
  });

  const entradas = Object.entries(porCondutor).sort((a, b) => b[1].km - a[1].km);
  const totalKm = entradas.reduce((s, [, v]) => s + v.km, 0);
  const mediaPorCondutor = entradas.length ? totalKm / entradas.length : 0;
  const ajustados = dados.filter(r => r.ajustado).length;

  const linhas = entradas.map(([email, v]) => {
    const c = _condutorPorEmailRel(email);
    const coop = c ? _cooperativaPorIdRel(c.cooperativa_id) : null;
    return [c?.nome || email, coop?.nome || '—', c?.placa || '—', `${Math.round(v.km).toLocaleString('pt-BR')} km`, String(v.registros)];
  });

  const top10 = entradas.slice(0, 10);

  return {
    kpis: [
      [`${Math.round(totalKm).toLocaleString('pt-BR')} km`, 'Total rodado'],
      [`${Math.round(mediaPorCondutor).toLocaleString('pt-BR')} km`, 'Média por condutor'],
      [entradas[0] ? _nomeCondutorRel(entradas[0][0]) : '—', 'Maior KM no período'],
      [String(ajustados), 'Registros ajustados manualmente'],
    ],
    colunas: ['Condutor', 'Cooperativa', 'Veículo', 'KM rodado', 'Registros'],
    linhas,
    grafico: {
      tipo: 'bar',
      labels: top10.map(([email]) => _nomeCondutorRel(email)),
      valores: top10.map(([, v]) => Math.round(v.km)),
      cores: top10.map((_, i) => _PALETA_REL[i % _PALETA_REL.length]),
      titulo: 'KM por condutor (top 10)',
      formatoValor: 'km'
    }
  };
}

function _calcularRelCondutores(f) {
  let dados = cacheCondutoresRel.slice();
  if (f.cooperativaId) dados = dados.filter(c => Number(c.cooperativa_id) === Number(f.cooperativaId));
  if (f.categoria) dados = dados.filter(c => (c.categoria || 'Não informada') === f.categoria);
  if (f.situacaoCnh) dados = dados.filter(c => _situacaoCnhRel(c.validade_cnh) === f.situacaoCnh);

  const vencendo = dados.filter(c => _situacaoCnhRel(c.validade_cnh) === 'Vence em breve').length;
  const vencidas = dados.filter(c => _situacaoCnhRel(c.validade_cnh) === 'Vencida').length;
  const cooperativasRepresentadas = new Set(dados.map(c => c.cooperativa_id).filter(id => id != null)).size;

  const linhas = dados
    .slice()
    .sort((a, b) => (a.validade_cnh || '9999-99-99').localeCompare(b.validade_cnh || '9999-99-99'))
    .map(c => {
      const coop = _cooperativaPorIdRel(c.cooperativa_id);
      const situacao = _situacaoCnhRel(c.validade_cnh);
      return [c.nome, coop?.nome || '—', c.categoria || '—', c.validade_cnh ? formatarDataBR(c.validade_cnh) : '—', situacao];
    });

  const contagemSituacao = {};
  dados.forEach(c => { const s = _situacaoCnhRel(c.validade_cnh); contagemSituacao[s] = (contagemSituacao[s] || 0) + 1; });
  const situacoesPresentes = Object.keys(contagemSituacao);

  return {
    kpis: [
      [String(dados.length), 'Condutores ativos'],
      [String(vencendo), 'CNH vencendo em 30 dias'],
      [String(vencidas), 'CNH vencida'],
      [String(cooperativasRepresentadas), 'Cooperativas representadas'],
    ],
    colunas: ['Condutor', 'Cooperativa', 'Categoria', 'Validade CNH', 'Situação'],
    linhas,
    linhaClasseStatusCol: 4,
    grafico: {
      tipo: 'doughnut',
      labels: situacoesPresentes,
      valores: situacoesPresentes.map(s => contagemSituacao[s]),
      cores: situacoesPresentes.map(s => _CORES_SITUACAO_CNH_REL[s] || '#94A3B8'),
      titulo: 'CNHs por situação'
    }
  };
}

function _calcularRelUnidades(f) {
  let dados = cacheSolicitacoesRel.filter(s => _dentroDoPeriodoRel(s.data_viagem, f.periodoDias));
  if (f.unidade) dados = dados.filter(s => s.unidade === f.unidade);
  if (f.setor) dados = dados.filter(s => s.setor === f.setor);

  const grupos = {};
  dados.forEach(s => {
    const chave = `${s.unidade || 'Sem unidade'}||${s.setor || 'Sem setor'}`;
    if (!grupos[chave]) grupos[chave] = { unidade: s.unidade || 'Sem unidade', setor: s.setor || 'Sem setor', viagens: 0, pessoas: 0, cancelamentos: 0 };
    grupos[chave].viagens += 1;
    grupos[chave].pessoas += Number(s.qtd_pessoas) || 0;
    if (['Cancelada', 'Desprezado'].includes(s.status)) grupos[chave].cancelamentos += 1;
  });

  const entradas = Object.values(grupos).sort((a, b) => b.viagens - a.viagens);
  const totalViagens = dados.length;
  const totalCancelamentos = entradas.reduce((s, g) => s + g.cancelamentos, 0);
  const unidadesDistintas = new Set(dados.map(s => s.unidade).filter(Boolean)).size;

  const linhas = entradas.map(g => [g.unidade, g.setor, String(g.viagens), String(g.pessoas), String(g.cancelamentos)]);

  // Gráfico por UNIDADE (padrão) - agrupamento à parte da tabela acima, que
  // continua detalhada por unidade+setor. EXCEÇÃO (pedido do usuário:
  // "apresente o nome do setor se for semed nesse gráfico"): quando a
  // unidade é a própria "SEMED" (sede/secretaria, sem escola vinculada), o
  // nome sozinho não diferencia as viagens - várias barras apareciam
  // idênticas como "SEMED" sem dizer de qual setor da secretaria era cada
  // uma. Só nesse caso o rótulo usa o nome do SETOR em vez do nome da
  // unidade; as demais unidades (escolas) continuam identificadas pelo
  // próprio nome, como sempre.
  const porUnidade = {};
  dados.forEach(s => {
    const unidade = s.unidade || 'Sem unidade';
    const ehSemed = unidade.trim().toLowerCase() === 'semed';
    const rotulo = ehSemed ? (s.setor || 'Sem setor') : unidade;
    porUnidade[rotulo] = (porUnidade[rotulo] || 0) + 1;
  });
  const top10Unidades = Object.entries(porUnidade).sort((a, b) => b[1] - a[1]).slice(0, 10);

  return {
    kpis: [
      [String(unidadesDistintas), 'Unidades com viagem no período'],
      [String(totalViagens), 'Total de viagens'],
      [entradas[0]?.unidade || '—', 'Unidade com mais viagens'],
      [`${_pctRel(totalCancelamentos, totalViagens)}%`, 'Cancelamento médio'],
    ],
    colunas: ['Unidade', 'Setor', 'Viagens', 'Pessoas', 'Cancelamentos'],
    linhas,
    grafico: {
      tipo: 'bar',
      labels: top10Unidades.map(([rotulo]) => rotulo),
      valores: top10Unidades.map(([, v]) => v),
      cores: top10Unidades.map((_, i) => _PALETA_REL[i % _PALETA_REL.length]),
      titulo: 'Viagens por unidade (top 10)'
    }
  };
}

// PEDIDO DO USUÁRIO ("incorporar os registros desse artigo na tela de
// relatórios"): aba própria pra Motoboy/Documentos, mesmo padrão das outras
// abas (KPIs + tabela + gráfico com rótulos) - cruza os mesmos dados de
// cacheSolicitacoesRel, só filtrados por Tipo = Motoboy. qtd_pessoas
// representa "documentos" pra esse tipo (mesma coluna reaproveitada da
// Nova Solicitação - ver pages/nova-solicitacao.js).
function _calcularRelMotoboy(f) {
  let dados = cacheSolicitacoesRel.filter(s => s.tipo_viagem === 'Motoboy' && _dentroDoPeriodoRel(s.data_viagem, f.periodoDias));
  if (f.status) dados = dados.filter(s => (s.status || 'Pendente') === f.status);
  if (f.unidade) dados = dados.filter(s => s.unidade === f.unidade);
  if (f.setor) dados = dados.filter(s => s.setor === f.setor);

  const total = dados.length;
  const documentos = dados.reduce((soma, s) => soma + (Number(s.qtd_pessoas) || 0), 0);
  const confirmadas = dados.filter(s => s.status === 'Confirmada').length;

  const contagemUnidade = {};
  dados.forEach(s => { const u = s.unidade || 'Sem unidade'; contagemUnidade[u] = (contagemUnidade[u] || 0) + 1; });
  const unidadeMaisFrequente = Object.entries(contagemUnidade).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  const linhas = dados
    .slice()
    .sort((a, b) => (b.data_viagem || '').localeCompare(a.data_viagem || ''))
    .map(s => [
      formatarDataBR(s.data_viagem),
      s.origem || '—',
      s.destino || '—',
      s.nome_ext || s.email_solicitante || '—',
      String(s.qtd_pessoas || 0),
      s.status || 'Pendente',
      _nomeCondutorRel(s.condutor_ida) || '—',
    ]);

  // Gráfico por UNIDADE (mesmo critério de _calcularRelUnidades, incluindo
  // a mesma exceção pra SEMED - ver comentário lá).
  const porUnidade = {};
  dados.forEach(s => {
    const unidade = s.unidade || 'Sem unidade';
    const ehSemed = unidade.trim().toLowerCase() === 'semed';
    const rotulo = ehSemed ? (s.setor || 'Sem setor') : unidade;
    porUnidade[rotulo] = (porUnidade[rotulo] || 0) + 1;
  });
  const top10Unidades = Object.entries(porUnidade).sort((a, b) => b[1] - a[1]).slice(0, 10);

  return {
    kpis: [
      [String(total), 'Entregas no período'],
      [String(documentos), 'Documentos transportados'],
      [`${_pctRel(confirmadas, total)}%`, 'Taxa de confirmação'],
      [unidadeMaisFrequente, 'Origem mais frequente'],
    ],
    colunas: ['Data', 'Origem', 'Destino', 'Solicitante', 'Documentos', 'Status', 'Motoboy'],
    linhas,
    linhaClasseStatusCol: 5,
    grafico: {
      tipo: 'bar',
      labels: top10Unidades.map(([rotulo]) => rotulo),
      valores: top10Unidades.map(([, v]) => v),
      cores: top10Unidades.map((_, i) => _PALETA_REL[i % _PALETA_REL.length]),
      titulo: 'Entregas de Motoboy por unidade (top 10)'
    }
  };
}

function _calcularRelCooperativas(f) {
  let cooperativas = cacheCooperativasRel.slice();
  if (f.cooperativaId) cooperativas = cooperativas.filter(c => Number(c.id) === Number(f.cooperativaId));

  const linhasCalc = cooperativas.map(coop => {
    const condutoresDaCoop = cacheCondutoresRel.filter(c => Number(c.cooperativa_id) === Number(coop.id));
    const emailsDaCoop = new Set(condutoresDaCoop.map(c => (c.email || '').toLowerCase()));

    const kmDaCoop = cacheKmRel.filter(r => _dentroDoPeriodoRel(r.data, f.periodoDias) && emailsDaCoop.has((r.email_condutor || '').toLowerCase()) && r.km_final != null && r.km_inicial != null);
    const totalKm = kmDaCoop.reduce((s, r) => s + (Number(r.km_final) - Number(r.km_inicial)), 0);

    const idsViagens = new Set();
    cacheSolicitacoesRel.forEach(s => {
      if (!_dentroDoPeriodoRel(s.data_viagem, f.periodoDias)) return;
      if (emailsDaCoop.has((s.condutor_ida || '').toLowerCase()) || emailsDaCoop.has((s.condutor_volta || '').toLowerCase())) idsViagens.add(s.id);
    });

    return { nome: coop.nome, condutores: condutoresDaCoop.length, km: totalKm, viagens: idsViagens.size };
  }).sort((a, b) => b.km - a.km);

  const totalKmGeral = linhasCalc.reduce((s, c) => s + c.km, 0);
  const totalCondutores = cacheCondutoresRel.length;
  const cooperativasAtivas = cacheCooperativasRel.filter(c => c.ativo !== false).length;

  const linhas = linhasCalc.map(c => [c.nome, String(c.condutores), `${Math.round(c.km).toLocaleString('pt-BR')} km`, String(c.viagens)]);
  const top10 = linhasCalc.slice(0, 10);

  return {
    kpis: [
      [String(cooperativasAtivas), 'Cooperativas ativas'],
      [String(totalCondutores), 'Condutores no total'],
      [linhasCalc[0]?.nome || '—', 'Maior KM no período'],
      [`${Math.round(totalKmGeral).toLocaleString('pt-BR')} km`, 'KM total (todas)'],
    ],
    colunas: ['Cooperativa', 'Condutores', 'KM rodado', 'Viagens atendidas'],
    linhas,
    grafico: {
      tipo: 'bar',
      labels: top10.map(c => c.nome),
      valores: top10.map(c => Math.round(c.km)),
      cores: top10.map((_, i) => _PALETA_REL[i % _PALETA_REL.length]),
      titulo: 'KM por cooperativa',
      formatoValor: 'km'
    }
  };
}

// ------------------------------------------------------------
// Renderização (KPIs + tabela + gráfico)
// ------------------------------------------------------------
// ------------------------------------------------------------
// Desenho comum a TODOS os relatórios: faixa de números, gráficos, tabela.
// d = { kpis:[{n,l,v?:{txt,cls}}], graficos:[html], colunas, linhas, statusCol?, vazio?, tituloTabela? }
// ------------------------------------------------------------
function _rvDesenhar(d) {
  const kpisEl = document.getElementById('rel-kpis');
  if (kpisEl) {
    kpisEl.style.display = d.kpis.length ? '' : 'none';
    kpisEl.innerHTML = d.kpis.map(k => `<div><b>${_escRel(k.n)}</b><span>${_escRel(k.l)}</span>${k.v ? `<em class="${k.v.cls || ''}">${_escRel(k.v.txt)}</em>` : ''}</div>`).join('');
  }
  const gEl = document.getElementById('rel-graficos');
  if (gEl) {
    gEl.style.display = d.graficos.length ? '' : 'none';
    gEl.innerHTML = d.graficos.join('');
  }
  const tit = document.getElementById('rel-tabela-titulo');
  if (tit) tit.textContent = d.tituloTabela || 'Detalhamento';
  const thead = document.getElementById('rel-tabela-thead');
  const tbody = document.getElementById('rel-tabela-tbody');
  if (thead) thead.innerHTML = d.colunas.length ? `<tr>${d.colunas.map(c => `<th>${_escRel(c)}</th>`).join('')}</tr>` : '';
  if (tbody) {
    if (!d.linhas.length) {
      tbody.innerHTML = `<tr><td colspan="${Math.max(d.colunas.length, 1)}" class="text-center text-slate-500 py-8">${_escRel(d.vazio || 'Nenhum dado no período/filtro selecionado.')}</td></tr>`;
    } else {
      tbody.innerHTML = d.linhas.map(linha => `<tr>${linha.map((valor, i) => (i === d.statusCol)
        ? `<td><span class="badge ${classeStatus(valor)}">${_escRel(valor)}</span></td>`
        : `<td${d.destaque ? d.destaque(linha, i) : ''}>${_escRel(valor)}</td>`).join('')}</tr>`).join('');
    }
  }
  const cont = document.getElementById('rel-contador-linhas');
  if (cont) cont.textContent = `${d.linhas.length} registro(s)`;
}

// Gráfico de barras em HTML: o nome (inteiro) fica acima da barra, o valor à direita.
// linhas: [[nome, valor, cor?, textoDoValor?]]
function _htmlBarras(titulo, linhas, opts = {}) {
  const max = Math.max(...linhas.map(r => Number(r[1]) || 0), 1);
  const lim = opts.limite || 12, mostra = linhas.slice(0, lim);
  const corpo = mostra.length ? mostra.map(r => `<div class="rv-barra"><div class="n"><span>${_escRel(r[0])}</span><b>${_escRel(r[3] != null ? r[3] : _numRel(r[1]))}</b></div><div class="t"><i style="width:${Math.max((Number(r[1]) || 0) / max * 100, (Number(r[1]) || 0) > 0 ? 1.5 : 0)}%;background:${_escRel(r[2] || _AC_REL)}"></i></div></div>`).join('')
    : '<p class="rv-nota">Sem dados no período.</p>';
  const mais = linhas.length > lim ? `<p class="rv-nota">Mostrando os ${lim} maiores de ${linhas.length}. A tabela abaixo traz todos.</p>` : '';
  return `<div class="rv-card"><h4>${_escRel(titulo)}</h4>${corpo}${mais}</div>`;
}

function _renderizarRelatorio(res) {
  _relatorioAtual = { titulo: RELATORIOS_REL[_relatorioAtivo].titulo, colunas: res.colunas, linhas: res.linhas };
  const g = res.grafico;
  const fmt = (v) => _formatarRotuloGraficoRel(v, g && g.formatoValor);
  _rvDesenhar({
    kpis: res.kpis.map(([n, l]) => ({ n, l })),
    graficos: g && g.labels.length ? [_htmlBarras(g.titulo, g.labels.map((nome, i) => [nome, g.valores[i], (g.cores || [])[i], fmt(g.valores[i])]))] : [],
    colunas: res.colunas, linhas: res.linhas, statusCol: res.linhaClasseStatusCol
  });
}

// Rótulo do valor nos gráficos: "km" para os relatórios que somam KM rodado,
// número simples (com separador de milhar) nos demais.
function _formatarRotuloGraficoRel(valor, formato) {
  const numero = Math.round(Number(valor) || 0).toLocaleString('pt-BR');
  return formato === 'km' ? `${numero} km` : numero;
}

// ------------------------------------------------------------
// Exportação (reaproveita XLSX/jsPDF já carregados no index.html - mesmo
// padrão de exportarAgendaXlsxUI/exportarAgendaPDF em pages/agenda.js)
// ------------------------------------------------------------
function exportarRelatorioXlsxUI() {
  if (typeof XLSX === 'undefined') return Components.Toast.error('Biblioteca de exportação não carregada');
  if (!_relatorioAtual.linhas.length) return Components.Toast.warning('Não há dados para exportar');
  const _seguroAba = n => n.replace(/[:\\/?*\[\]]/g, '-').slice(0, 30);

  const linhasObj = _relatorioAtual.linhas.map(linha => {
    const obj = {};
    _relatorioAtual.colunas.forEach((col, i) => { obj[col] = linha[i]; });
    return obj;
  });

  const planilha = XLSX.utils.json_to_sheet(linhasObj);
  const livro = XLSX.utils.book_new();
  // Nomes de aba do Excel não podem ter : \ / ? * [ ] (o título do relatório
  // tem "/", ex. "Viagens / Solicitações" - sem isso o SheetJS lança erro).
  const nomeAba = _relatorioAtual.titulo.replace(/[:\\/?*\[\]]/g, '-').slice(0, 30);
  XLSX.utils.book_append_sheet(livro, planilha, nomeAba);
  (_relatorioAtual.extras || []).forEach(ex => {
    const objs = ex.linhas.map(l => { const o = {}; ex.colunas.forEach((c, i) => { o[c] = l[i]; }); return o; });
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(objs.length ? objs : [{}]), _seguroAba(ex.nome));
  });
  XLSX.writeFile(livro, `MarkCarro_Relatorio_${_relatorioAtivo}.xlsx`);
}

function exportarRelatorioPDF() {
  if (typeof window.jspdf === 'undefined') return Components.Toast.error('Biblioteca de geração de PDF não carregada');
  if (!_relatorioAtual.linhas.length) return Components.Toast.warning('Não há dados para gerar o relatório');

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const LP = doc.internal.pageSize.getWidth();
  if (typeof LOGO_PDF_B64 !== 'undefined') doc.addImage(LOGO_PDF_B64, 'PNG', 10, 4, 9, 9);
  doc.setTextColor(15, 23, 42); doc.setFontSize(12.5); doc.setFont('helvetica', 'bold');
  doc.text(`MarkCarro | ${_relatorioAtual.titulo}`, 22, 9);
  doc.setFontSize(8.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(100, 116, 139);
  doc.text(CONFIG.ORGAO || 'SEMED Nova Lima', 22, 13.5);
  doc.setFontSize(9); doc.text('Relatório', LP - 10, 9, { align: 'right' });
  doc.setFillColor(250, 204, 21); doc.rect(10, 16, LP - 20, 0.8, 'F');
  doc.setTextColor(0, 0, 0);

  doc.autoTable({
    startY: 20, margin: { left: 10, right: 10 },
    body: [['GERADO EM', new Date().toLocaleString('pt-BR'), 'REGISTROS', String(_relatorioAtual.linhas.length)]],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, textColor: [0, 0, 0] },
    columnStyles: {
      0: { fillColor: [191, 219, 254], fontStyle: 'bold', cellWidth: 30 },
      1: { cellWidth: 90 },
      2: { fillColor: [191, 219, 254], fontStyle: 'bold', cellWidth: 30 },
      3: { cellWidth: 20 },
    },
  });

  const _estiloTab = {
    theme: 'grid',
    styles: { fontSize: 7.5, cellPadding: 1.5, valign: 'middle', lineColor: [148, 163, 184], lineWidth: 0.15, overflow: 'linebreak' },
    headStyles: { fillColor: [250, 204, 21], textColor: [0, 0, 0], fontStyle: 'bold', halign: 'center', fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  };
  if (_relatorioAtual.subtitulo) {
    doc.setFontSize(9); doc.setTextColor(51, 65, 85);
    doc.text(_relatorioAtual.subtitulo, 10, doc.lastAutoTable.finalY + 6);
    doc.lastAutoTable.finalY += 3;
  }
  doc.autoTable({
    startY: doc.lastAutoTable.finalY + 5, margin: { left: 10, right: 10 },
    head: [_relatorioAtual.colunas.map(c => c.toUpperCase())],
    body: _relatorioAtual.linhas,
    ..._estiloTab,
  });
  (_relatorioAtual.extras || []).forEach(ex => {
    doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 23, 42);
    let y = doc.lastAutoTable.finalY + 9;
    if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 14; }
    doc.text(ex.nome, 10, y);
    doc.autoTable({ startY: y + 2, margin: { left: 10, right: 10 }, head: [ex.colunas.map(c => c.toUpperCase())], body: ex.linhas, ..._estiloTab });
  });

  const paginas = doc.internal.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120);
    doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')} - Página ${i} de ${paginas}`, 10, doc.internal.pageSize.getHeight() - 8);
  }

  doc.save(`markcarro-relatorio-${_relatorioAtivo}-${Date.now()}.pdf`);
}

// ============================================================
// ETAPA 6 - Painel analítico e Comparar secretarias
// ============================================================
// Painel = secretaria em que a pessoa trabalha (os dados já vêm filtrados
// pelo banco). Comparar = só totais somados por secretaria liberada pelo
// superadmin (função comparar_secretarias): nunca viagens, pessoas,
// unidades ou destinos de outra secretaria; KM não entra na comparação.
let _temComparacaoRel = false;
let _metricaCompRel = 'viagens';
const _AC_REL = '#1e40af', _AC2_REL = '#93b4ee';

function _escRel(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function _numRel(n, casas) { return Number(n || 0).toLocaleString('pt-BR', casas ? { minimumFractionDigits: casas, maximumFractionDigits: casas } : {}); }
function _addDiasRel(iso, n) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
function _diaISORel(v) { return v ? dataLocalISO(new Date(v)) : ''; }
function _brRel(iso) { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }

// Período escolhido -> {ini, fim, iniAnt, fimAnt, rotulo}
function _periodoPainelRel() {
  const v = document.getElementById('rp-periodo')?.value || '30';
  const hoje = dataLocalISO(new Date());
  let ini, fim = hoje;
  if (v === 'mes') { ini = hoje.slice(0, 8) + '01'; }
  else if (v === 'mespassado') {
    const f = _addDiasRel(hoje.slice(0, 8) + '01', -1);
    ini = f.slice(0, 8) + '01'; fim = f;
  } else { ini = _addDiasRel(hoje, -(Number(v) - 1)); }
  const dias = Math.round((Date.parse(fim) - Date.parse(ini)) / 86400000) + 1;
  const fimAnt = _addDiasRel(ini, -1), iniAnt = _addDiasRel(fimAnt, -(dias - 1));
  return { ini, fim, iniAnt, fimAnt, dias, rotulo: `${_brRel(ini)} a ${_brRel(fim)}` };
}

function _variacaoRel(atual, ant, tipo) {
  // tipo: 'pct' (contagem), 'pp' (pontos de taxa), 'dias'
  if (atual == null || ant == null) return { txt: 'sem período anterior', cls: '' };
  const dif = atual - ant;
  if (tipo === 'pp') return { txt: Math.abs(dif) < 0.5 ? 'igual ao período anterior' : `${dif > 0 ? '+' : '-'}${_numRel(Math.abs(Math.round(dif)))} pontos`, cls: '' };
  if (tipo === 'dias') return { txt: Math.abs(dif) < 0.05 ? 'igual ao período anterior' : `${dif > 0 ? '+' : '-'}${_numRel(Math.abs(dif), 1)} dia(s)`, cls: '' };
  if (ant === 0) return { txt: atual === 0 ? 'igual ao período anterior' : 'sem base anterior', cls: '' };
  const pct = Math.round(dif / ant * 100);
  return { txt: pct === 0 ? 'igual ao período anterior' : `${pct > 0 ? '+' : '-'}${Math.abs(pct)}% vs período anterior`, cls: '' };
}

function _indicadoresPainelRel(dados, kmReg, condAtivosEmails) {
  const total = dados.length;
  const por = st => dados.filter(s => s.status === st).length;
  const diffs = dados.map(s => {
    const a = _diaISORel(s.data_solicitacao), b = String(s.data_viagem || '').slice(0, 10);
    return (a && b) ? Math.round((Date.parse(b) - Date.parse(a)) / 86400000) : null;
  }).filter(d => d != null && d >= 0);
  const km = kmReg.filter(r => r.km_final != null && r.km_final !== '' && r.km_inicial != null)
    .reduce((s, r) => s + (Number(r.km_final) - Number(r.km_inicial)), 0);
  const emails = new Set();
  dados.forEach(s => { [s.condutor_ida, s.condutor_volta].forEach(e => { if (e && condAtivosEmails.has(String(e).toLowerCase())) emails.add(String(e).toLowerCase()); }); });
  return {
    viagens: total,
    pessoas: dados.reduce((s, x) => s + (Number(x.qtd_pessoas) || 0), 0),
    confirmacao: total ? por('Confirmada') / total * 100 : null,
    cancelamento: total ? por('Cancelada') / total * 100 : null,
    desprezadas: por('Desprezado'),
    antecedencia: diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null,
    km, condutores: emails.size
  };
}

// ----- gráficos em SVG -----
function _svgEl(tag, attrs, txt) {
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${_escRel(v)}"`).join(' ');
  return `<${tag} ${a}>${txt != null ? _escRel(txt) : ''}</${tag}>`.replace(/<(line|rect|circle|polyline) ([^>]*)><\/\1>/, '<$1 $2/>');
}
function _svgBarrasH(linhas, corPadrao) {
  if (!linhas.length) return '<p class="rv-nota">Sem dados no período.</p>';
  const W = 520, rowH = 30, l = 175, mx = Math.max(...linhas.map(r => r[1]), 1);
  let o = '';
  linhas.forEach((r, i) => {
    const y = i * rowH + 4, w = Math.max((W - l - 60) * r[1] / mx, 2);
    const nome = r[0].length > 24 ? r[0].slice(0, 23) + '…' : r[0];
    o += `<g><title>${_escRel(r[0])}: ${_numRel(r[1])}</title>`
      + _svgEl('text', { x: l - 8, y: y + 16, 'text-anchor': 'end', 'font-size': 13 }, nome)
      + _svgEl('rect', { x: l, y: y + 2, width: w, height: 18, rx: 4, fill: r[2] || corPadrao || _AC_REL })
      + _svgEl('text', { x: l + w + 6, y: y + 16, 'font-size': 13, 'font-weight': 600 }, _numRel(r[1])) + '</g>';
  });
  return `<svg viewBox="0 0 ${W} ${linhas.length * rowH + 10}" role="img">${o}</svg>`;
}
function _svgLinhaDias(dias) { // dias: [[iso, n]]
  const W = 520, H = 210, l = 34, b = 26, t = 12, r = 8;
  const max = Math.max(...dias.map(d => d[1]), 1), topo = max <= 5 ? max : Math.ceil(max / 5) * 5;
  const px = i => l + (W - l - r) * (dias.length > 1 ? i / (dias.length - 1) : 0.5);
  const py = y => H - b - (H - b - t) * y / topo;
  let o = '';
  [0, topo / 2, topo].forEach(y => { o += _svgEl('line', { x1: l, x2: W - r, y1: py(y), y2: py(y), stroke: '#e2e8f0' }) + _svgEl('text', { x: l - 6, y: py(y) + 4, 'text-anchor': 'end', 'font-size': 12 }, _numRel(Math.round(y * 10) / 10)); });
  o += _svgEl('polyline', { points: dias.map((d, i) => `${px(i)},${py(d[1])}`).join(' '), fill: 'none', stroke: _AC_REL, 'stroke-width': 2 });
  dias.forEach((d, i) => { o += `<g><title>${_brRel(d[0])}: ${d[1]} viagem(ns)</title><circle cx="${px(i)}" cy="${py(d[1])}" r="9" fill="transparent"/><circle cx="${px(i)}" cy="${py(d[1])}" r="${dias.length > 45 ? 1.8 : 3}" fill="${_AC_REL}"/></g>`; });
  const marcas = Math.min(4, dias.length);
  for (let k = 0; k < marcas; k++) {
    const i = marcas === 1 ? 0 : Math.round(k * (dias.length - 1) / (marcas - 1));
    o += _svgEl('text', { x: px(i), y: H - 8, 'text-anchor': k === 0 ? 'start' : (k === marcas - 1 ? 'end' : 'middle'), 'font-size': 12 }, _brRel(dias[i][0]).slice(0, 5));
  }
  return `<svg viewBox="0 0 ${W} ${H}" role="img">${o}</svg>`;
}
const _DIAS_SEM_REL = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const _FAIXAS_HORA_REL = [['até 7h', 0, 8], ['8-9h', 8, 10], ['10-11h', 10, 12], ['12-13h', 12, 14], ['14-15h', 14, 16], ['16h+', 16, 25]];
function _matrizCalorRel(dados) {
  const m = Array.from({ length: 7 }, () => _FAIXAS_HORA_REL.map(() => 0));
  dados.forEach(s => {
    const dt = String(s.data_viagem || '').slice(0, 10), h = parseInt(String(s.hora_saida || '').slice(0, 2), 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || isNaN(h)) return;
    const dow = new Date(Date.UTC(+dt.slice(0, 4), +dt.slice(5, 7) - 1, +dt.slice(8, 10))).getUTCDay();
    const j = _FAIXAS_HORA_REL.findIndex(f => h >= f[1] && h < f[2]);
    if (j >= 0) m[dow][j]++;
  });
  return m;
}
function _svgCalor(m) {
  const dias = [1, 2, 3, 4, 5, 6, 0].filter(d => d >= 1 && d <= 5 || m[d].some(v => v > 0));
  const mx = Math.max(...dias.flatMap(d => m[d]), 1), l = 44, t = 8, cw = 72, ch = 30;
  if (!dias.some(d => m[d].some(v => v > 0))) return '<p class="rv-nota">Sem dados no período.</p>';
  let o = '';
  dias.forEach((d, i) => { o += _svgEl('text', { x: l - 8, y: t + i * ch + 20, 'text-anchor': 'end', 'font-size': 13 }, _DIAS_SEM_REL[d]); });
  _FAIXAS_HORA_REL.forEach((f, j) => { o += _svgEl('text', { x: l + j * cw + cw / 2, y: t + dias.length * ch + 16, 'text-anchor': 'middle', 'font-size': 12 }, f[0]); });
  dias.forEach((d, i) => m[d].forEach((v, j) => {
    const a = 0.1 + 0.9 * v / mx;
    o += `<g><title>${_DIAS_SEM_REL[d]}, ${_FAIXAS_HORA_REL[j][0]}: ${v} viagem(ns)</title>`
      + _svgEl('rect', { x: l + j * cw + 2, y: t + i * ch + 2, width: cw - 4, height: ch - 4, rx: 4, fill: _AC_REL, 'fill-opacity': v ? a : 0.04 })
      + _svgEl('text', { x: l + j * cw + cw / 2, y: t + i * ch + 20, 'text-anchor': 'middle', 'font-size': 12, style: 'fill:' + (v && a > 0.5 ? '#fff' : '#1e293b') }, v) + '</g>';
  }));
  return `<svg viewBox="0 0 ${l + _FAIXAS_HORA_REL.length * cw + 4} ${t + dias.length * ch + 24}" role="img">${o}</svg>`;
}

// ----- Painel analítico -----
function _calcularPainelRel() {
  const p = _periodoPainelRel();
  const unid = document.getElementById('rp-unidade')?.value || '';
  const base = cacheSolicitacoesRel.filter(s => !unid || s.unidade === unid);
  const noPer = (s, a, b) => { const d = String(s.data_viagem || '').slice(0, 10); return d >= a && d <= b; };
  const dados = base.filter(s => noPer(s, p.ini, p.fim));
  const ant = base.filter(s => noPer(s, p.iniAnt, p.fimAnt));
  const kmDe = (a, b) => cacheKmRel.filter(r => { const d = String(r.data || '').slice(0, 10); return d >= a && d <= b; });
  const condAtivos = new Set(cacheCondutoresRel.map(c => String(c.email || '').toLowerCase()).filter(Boolean));
  const A = _indicadoresPainelRel(dados, kmDe(p.ini, p.fim), condAtivos);
  const B = _indicadoresPainelRel(ant, kmDe(p.iniAnt, p.fimAnt), condAtivos);

  const hoje = dataLocalISO(new Date()), limite = _addDiasRel(hoje, -2);
  const parados = base.filter(s => (s.status || 'Pendente') === 'Pendente' && String(s.data_viagem || '').slice(0, 10) >= hoje && _diaISORel(s.data_solicitacao) && _diaISORel(s.data_solicitacao) < limite).length;

  const v = (a, b, tipo) => _variacaoRel(a, b, tipo);
  const kpis = [
    { n: _numRel(A.viagens), l: 'Viagens', v: v(A.viagens, B.viagens, 'pct'), ex: [A.viagens, B.viagens] },
    { n: _numRel(A.pessoas), l: 'Pessoas transportadas', v: v(A.pessoas, B.pessoas, 'pct'), ex: [A.pessoas, B.pessoas] },
    { n: A.confirmacao == null ? '—' : `${Math.round(A.confirmacao)}%`, l: 'Taxa de confirmação', v: v(A.confirmacao, B.confirmacao, 'pp'), ex: [A.confirmacao == null ? '—' : Math.round(A.confirmacao) + '%', B.confirmacao == null ? '—' : Math.round(B.confirmacao) + '%'] },
    { n: A.cancelamento == null ? '—' : `${Math.round(A.cancelamento)}%`, l: 'Taxa de cancelamento', v: v(A.cancelamento, B.cancelamento, 'pp'), ex: [A.cancelamento == null ? '—' : Math.round(A.cancelamento) + '%', B.cancelamento == null ? '—' : Math.round(B.cancelamento) + '%'] },
    { n: _numRel(A.desprezadas), l: 'Viagens desprezadas', v: v(A.desprezadas, B.desprezadas, 'pct'), ex: [A.desprezadas, B.desprezadas] },
    { n: A.antecedencia == null ? '—' : `${_numRel(A.antecedencia, 1)} dias`, l: 'Antecedência média', v: v(A.antecedencia, B.antecedencia, 'dias'), ex: [A.antecedencia == null ? '—' : _numRel(A.antecedencia, 1) + ' dias', B.antecedencia == null ? '—' : _numRel(B.antecedencia, 1) + ' dias'] },
    { n: `${_numRel(Math.round(A.km))} km`, l: 'KM rodado', v: v(A.km, B.km, 'pct'), ex: [Math.round(A.km) + ' km', Math.round(B.km) + ' km'] },
    { n: _numRel(parados), l: 'Pendentes há mais de 2 dias', v: { txt: 'situação de hoje', cls: '' }, ex: [parados, '—'] },
    { n: `${_numRel(A.condutores)} de ${_numRel(condAtivos.size)}`, l: 'Condutores ativos', v: v(A.condutores, B.condutores, 'pct'), ex: [`${A.condutores} de ${condAtivos.size}`, `${B.condutores} de ${condAtivos.size}`] },
  ];
  // sinal de cor só onde "mais" é claramente bom/ruim
  const bom = { 'Viagens': 1, 'Pessoas transportadas': 1, 'Taxa de confirmação': 1, 'Taxa de cancelamento': -1, 'Viagens desprezadas': -1, 'KM rodado': 0 };
  kpis.forEach(k => {
    const sinal = bom[k.l]; const t = k.v.txt;
    if (sinal && (t.startsWith('+') || t.startsWith('-'))) k.v.cls = ((t.startsWith('+') ? 1 : -1) * sinal) > 0 ? 'rp-up' : 'rp-dn';
  });

  const porDia = {}; dados.forEach(s => { const d = String(s.data_viagem || '').slice(0, 10); porDia[d] = (porDia[d] || 0) + 1; });
  const dias = []; for (let d = p.ini; d <= p.fim; d = _addDiasRel(d, 1)) dias.push([d, porDia[d] || 0]);
  const porStatus = {}; dados.forEach(s => { const st = s.status || 'Pendente'; porStatus[st] = (porStatus[st] || 0) + 1; });
  const status = _ORDEM_STATUS_REL.filter(st => porStatus[st]).map(st => [st, porStatus[st], _CORES_STATUS_REL[st]]);
  const porUnid = {}; dados.forEach(s => { const u = s.unidade || '—'; porUnid[u] = (porUnid[u] || 0) + 1; });
  const unidades = Object.entries(porUnid).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  const calor = _matrizCalorRel(dados);
  return { p, unid, kpis, dias, status, unidades, calor };
}

function _renderPainelRel() {
  const r = _calcularPainelRel();
  const sub = document.getElementById('rel-subtitulo');
  if (sub) sub.textContent = `Secretaria em que você está trabalhando, de ${r.p.rotulo}${r.unid ? ' — ' + r.unid : ''}. Variação comparada aos ${r.p.dias} dias anteriores (${_brRel(r.p.iniAnt)} a ${_brRel(r.p.fimAnt)}).`;
  const faixasTab = _FAIXAS_HORA_REL.map(f => f[0]);
  _rvDesenhar({
    kpis: r.kpis.map(k => ({ n: k.n, l: k.l, v: k.v })),
    graficos: [
      `<div class="rv-card"><h4>Viagens por dia</h4>${_svgLinhaDias(r.dias)}</div>`,
      _htmlBarras('Viagens por status', r.status),
      _htmlBarras('Unidades que mais pedem', r.unidades.map(u => [u[0], u[1]]), { limite: 8 }),
      `<div class="rv-card"><h4>Dia da semana e horário de saída</h4>${_svgCalor(r.calor)}</div>`
    ],
    colunas: ['Indicador', 'Período atual', 'Período anterior', 'Variação'],
    linhas: r.kpis.map(k => [k.l, k.ex[0], k.ex[1], k.v.txt]),
    tituloTabela: 'Indicadores do período'
  });
  const faixas = _FAIXAS_HORA_REL.map(f => f[0]);
  _relatorioAtual = {
    titulo: 'Painel analítico',
    colunas: ['Indicador', 'Período atual', 'Período anterior', 'Variação'],
    linhas: r.kpis.map(k => [k.l, k.ex[0], k.ex[1], k.v.txt]),
    subtitulo: `Período: ${r.p.rotulo}${r.unid ? ' | Unidade: ' + r.unid : ''}`,
    extras: [
      { nome: 'Viagens por dia', colunas: ['Data', 'Viagens'], linhas: r.dias.map(d => [_brRel(d[0]), d[1]]) },
      { nome: 'Por status', colunas: ['Status', 'Viagens'], linhas: r.status.map(s => [s[0], s[1]]) },
      { nome: 'Unidades', colunas: ['Unidade', 'Viagens'], linhas: r.unidades.map(u => [u[0], u[1]]) },
      { nome: 'Dia x horário', colunas: ['Dia', ...faixas], linhas: [1, 2, 3, 4, 5, 6, 0].map(d => [_DIAS_SEM_REL[d], ...r.calor[d]]) },
    ]
  };
}

// ----- Comparar secretarias -----
const _METRICAS_COMP_REL = {
  viagens: { rot: 'Viagens', val: s => s.viagens, fmt: v => _numRel(v) },
  pessoas: { rot: 'Pessoas', val: s => s.pessoas, fmt: v => _numRel(v) },
  cancelamento: { rot: 'Cancelamento', val: s => s.viagens ? s.canceladas / s.viagens * 100 : 0, fmt: v => `${Math.round(v)}%` },
  desprezadas: { rot: 'Desprezadas', val: s => s.desprezadas, fmt: v => _numRel(v) },
  antecedencia: { rot: 'Antecedência', val: s => s.antecedencia_media == null ? 0 : Number(s.antecedencia_media), fmt: v => `${_numRel(v, 1)} dias` },
};

let _cacheCompRel = { chave: '', lista: null };
let _tokenCompRel = 0;

async function _renderCompararRel() {
  const sub = document.getElementById('rel-subtitulo');
  const sel = document.getElementById('rp-metrica');
  if (sel) sel.value = _metricaCompRel;
  if (!_temComparacaoRel) {
    if (sub) sub.textContent = '';
    _rvDesenhar({ kpis: [], graficos: [], colunas: [], linhas: [], vazio: 'Nenhuma secretaria foi liberada para comparação. Peça ao superadmin para liberar secretarias na tela Secretarias.' });
    _relatorioAtual = { titulo: 'Comparar secretarias', colunas: [], linhas: [] };
    return;
  }
  const p = _periodoPainelRel();
  if (sub) sub.textContent = `Somente totais por secretaria, de ${p.rotulo}. Nunca aparecem viagens, pessoas, unidades ou destinos de outra secretaria; o KM não entra nesta comparação.`;
  const chave = `${p.ini}|${p.fim}`;
  let lista = _cacheCompRel.chave === chave ? _cacheCompRel.lista : null;
  if (!lista) {
    const meu = ++_tokenCompRel;
    const gEl = document.getElementById('rel-graficos');
    document.getElementById('rel-kpis').style.display = 'none';
    if (gEl) { gEl.style.display = ''; gEl.innerHTML = '<div class="rv-card"><p class="rv-nota">Carregando…</p></div>'; }
    try {
      lista = await Promise.race([
        compararSecretarias(p.ini, p.fim),
        new Promise((_, rej) => setTimeout(() => rej(new Error('tempo esgotado')), 25000))
      ]);
    } catch (e) {
      console.error('Comparar secretarias:', e);
      if (meu === _tokenCompRel && _relatorioAtivo === 'comparar') _rvDesenhar({ kpis: [], graficos: [], colunas: [], linhas: [], vazio: 'Não foi possível carregar a comparação agora. Toque em Atualizar para tentar de novo.' });
      return;
    }
    if (meu !== _tokenCompRel || _relatorioAtivo !== 'comparar') return;
    _cacheCompRel = { chave, lista };
  }
  const m = _METRICAS_COMP_REL[_metricaCompRel];
  const soma = f => lista.reduce((t, s) => t + (Number(f(s)) || 0), 0);
  const totV = soma(s => s.viagens), totC = soma(s => s.canceladas);
  const pondAnt = totV ? lista.reduce((t, s) => t + (s.antecedencia_media == null ? 0 : Number(s.antecedencia_media) * (Number(s.viagens) || 0)), 0) / totV : null;
  const kpis = [
    { n: _numRel(lista.length), l: 'Secretarias comparadas' },
    { n: _numRel(totV), l: 'Viagens no total' },
    { n: _numRel(soma(s => s.pessoas)), l: 'Pessoas no total' },
    { n: totV ? `${Math.round(totC / totV * 100)}%` : '—', l: 'Cancelamento geral' },
    { n: pondAnt == null ? '—' : `${_numRel(pondAnt, 1)} dias`, l: 'Antecedência média' }
  ];
  const linhasG = lista.map(s => [(s.sigla || s.nome) + (s.propria ? ' (você)' : ''), m.val(s), s.propria ? _AC_REL : _AC2_REL, m.fmt(m.val(s))]);
  const linhas = lista.map(s => [(s.sigla || s.nome) + (s.propria ? ' (você)' : ''), _numRel(s.viagens), _numRel(s.pessoas),
    s.viagens ? `${Math.round(s.canceladas / s.viagens * 100)}%` : '—', _numRel(s.desprezadas), s.antecedencia_media == null ? '—' : `${_numRel(Number(s.antecedencia_media), 1)} dias`]);
  const colunas = ['Secretaria', 'Viagens', 'Pessoas', 'Cancelamento', 'Desprezadas', 'Antecedência média'];
  _rvDesenhar({
    kpis,
    graficos: [_htmlBarras(`${m.rot} no período, por secretaria`, linhasG, { limite: 30 })],
    colunas, linhas, tituloTabela: 'Detalhe por secretaria',
    destaque: (l, i) => (i === 0 && String(l[0]).endsWith('(você)')) ? ' style="font-weight:600"' : ''
  });
  _relatorioAtual = { titulo: 'Comparar secretarias', colunas, linhas, subtitulo: `Período: ${p.rotulo}` };
}

function selecionarMetricaComparacao(k) {
  if (!_METRICAS_COMP_REL[k]) return;
  _metricaCompRel = k;
  _renderCompararRel();
}

// Expor globalmente
window.selecionarMetricaComparacao = selecionarMetricaComparacao;
window.carregarRelatorios = carregarRelatorios;
window.selecionarRelatorio = selecionarRelatorio;
window.aplicarFiltrosRelatorio = aplicarFiltrosRelatorio;
window.limparFiltrosRelatorio = limparFiltrosRelatorio;
window.exportarRelatorioXlsxUI = exportarRelatorioXlsxUI;
window.exportarRelatorioPDF = exportarRelatorioPDF;
