// ============================================================
// MARKCARRO - Página: Registro de KM
// ============================================================

let _chartHistoricoKm = null;

let _kmDataSel = null;

// Escolha do dia (hoje e até 3 dias atrás) - o motorista pode lançar km de
// dias recentes; passado esse prazo só o admin lança (Km pendentes).
function _kmDatasRecentes() {
  const hoje = dataLocalISO();
  const base = new Date(hoje + 'T12:00:00');
  const rot = ['Hoje', 'Ontem', 'Anteontem'];
  const out = [];
  for (let k = 0; k <= 3; k++) {
    const d = new Date(base); d.setDate(d.getDate() - k);
    out.push({ iso: dataLocalISO(d), rot: k < 3 ? rot[k] : formatarDataBR(dataLocalISO(d)) });
  }
  return out;
}

function selecionarDataRegistroKm(iso) {
  carregarRegistroKm(iso);
}

async function carregarRegistroKm(dataEscolhida) {
  // BUG ENCONTRADO ("registro de km não está carregando os registros de km
  // anteriores, nem gerando gráficos"): comparação com case sensível
  // (=== 'condutor') - o resto do app (ex.: pages/login.js) já compara com
  // .toLowerCase(), porque o valor gravado no perfil nem sempre é
  // "condutor" tudo minúsculo. Sem essa correção, a função saía (return)
  // ANTES até de chamar carregarHistoricoKm() - por isso nada carregava.
  const _ehCondutor = usuarioAtual?.tipo?.toLowerCase() === 'condutor';
  if (!usuarioAtual || (!_ehCondutor && !window._foSolicitanteComCarro)) return;

  const conteudo = document.getElementById('km-conteudo');
  if (typeof foCarregarAtalhoCondutor === 'function') foCarregarAtalhoCondutor();
  conteudo.innerHTML = '<div class="p-4 text-center">Carregando status...</div>';

  try {
    const hoje = dataLocalISO();
    const datas = _kmDatasRecentes();
    _kmDataSel = (typeof dataEscolhida === 'string' && datas.some(d => d.iso === dataEscolhida)) ? dataEscolhida : hoje;
    const ehHoje = _kmDataSel === hoje;
    const registro = await buscarKM_porData(usuarioAtual.email, _kmDataSel);
    const rotDia = escHtml((datas.find(d => d.iso === _kmDataSel) || {}).rot || '');

    const chips = `<div class="kma-lab">Data <span style="font-weight:400;color:#64748b">(prazo de 3 dias)</span></div><div class="kma-pilulas" role="group" aria-label="Dia do registro">${datas.map(d =>
      `<button type="button" class="kma-pilula ${d.iso === _kmDataSel ? 'kma-on' : ''}" aria-pressed="${d.iso === _kmDataSel}" onclick="selecionarDataRegistroKm('${d.iso}')">${escHtml(d.rot)}<br><small style="font-weight:400">${escHtml(formatarDataBR(d.iso).slice(0, 5))}</small></button>`).join('')}</div>`;

    // Antes usava classes do Bootstrap (alert/form-control/form-label/
    // "btn btn-x"/w-100) que não existem neste app (só Tailwind) - a tela
    // inteira aparecia sem nenhum estilo (caixa branca crua, botão sem cor).
    // Trocado pelas classes reais da aplicação (.alert-box+.alert-*,
    // .input-field, .btn-*).
    if (registro && registro.km_final) {
      // Km salvo não se edita: a correção é um pedido ao admin (até 2 dias).
      const dentroPrazo = _kmaDiasAtrasRegistro(_kmDataSel) <= 2;
      conteudo.innerHTML = chips + `
        <div class="alert-box alert-success mb-3">
          <h6 class="font-semibold mb-1">✅ Registro de ${rotDia.toLowerCase()} completo</h6>
          <p>Inicial: ${registro.km_inicial} km | Final: ${registro.km_final} km | Rodado: ${registro.km_final - registro.km_inicial} km</p>
        </div>
        ${dentroPrazo
          ? '<button class="btn-outline w-full" onclick="pedirCorrecaoKmDia()">Pedir correção ao admin</button>'
          : '<p class="text-sm text-slate-500">O prazo de 2 dias para pedir correção acabou. Fale com o admin.</p>'}
      `;
      window._kmRegistroAtual = registro;
    } else if (registro) {
      conteudo.innerHTML = chips + `
        <div class="alert-box alert-warning mb-3">
          <h6 class="font-semibold mb-1">⏳ Aguardando KM Final</h6>
          <p>KM Inicial: ${registro.km_inicial} km</p>
        </div>
        <div class="mb-3">
          <label class="block text-sm font-medium text-slate-700 mb-1" for="km-final-input">KM Final</label>
          <input type="number" inputmode="numeric" id="km-final-input" class="input-field" placeholder="Ex: 12500">
        </div>
        <button class="btn-success w-full" onclick="registrarKmFinalUI()">Salvar KM Final</button>
      `;
    } else if (ehHoje) {
      conteudo.innerHTML = chips + `
        <div class="alert-box alert-info mb-3">
          <h6 class="font-semibold mb-1">📝 Registrar KM Inicial</h6>
        </div>
        <div class="mb-3">
          <label class="block text-sm font-medium text-slate-700 mb-1" for="km-inicial-input">KM Inicial</label>
          <input type="number" inputmode="numeric" id="km-inicial-input" class="input-field" placeholder="Ex: 12350">
        </div>
        <button class="btn-primary w-full" onclick="registrarKmInicialUI()">Salvar KM Inicial</button>
      `;
    } else {
      // Dia recente sem registro: lança entrada e encerramento juntos.
      conteudo.innerHTML = chips + `
        <div class="alert-box alert-info mb-3">
          <h6 class="font-semibold mb-1">📝 Lançar o km de ${rotDia.toLowerCase()}</h6>
          <p class="text-sm">Prazo de 3 dias. Depois disso, só o admin lança.</p>
        </div>
        <div class="grid grid-cols-2 gap-2 mb-3">
          <div><label class="block text-sm font-medium text-slate-700 mb-1" for="km-inicial-input">KM Inicial</label>
            <input type="number" inputmode="numeric" id="km-inicial-input" class="input-field" placeholder="Ex: 12350"></div>
          <div><label class="block text-sm font-medium text-slate-700 mb-1" for="km-final-input">KM Final</label>
            <input type="number" inputmode="numeric" id="km-final-input" class="input-field" placeholder="Ex: 12500"></div>
        </div>
        <button class="btn-primary w-full" onclick="registrarKmDiaCompletoUI()">Salvar km do dia</button>
      `;
    }

    // total e linha do dia (entrada, viagens, encerramento)
    if (typeof kmaHtmlLinhaDoDia === 'function') {
      try { const h = await kmaHtmlLinhaDoDia(_kmDataSel, registro); if (h) conteudo.insertAdjacentHTML('beforeend', '<div class="mt-4">' + h + '</div>'); } catch (e2) { /* sem linha do dia */ }
    }
    carregarHistoricoKm();
  } catch (e) {
    // Secretário sem motorista: se o registro diário de KM ainda não está liberado para o perfil dele, o abastecimento (acima) continua valendo.
    if (!_ehCondutor) conteudo.innerHTML = '<div class="alert-box alert-info"><p>O registro diário de KM ainda não está liberado para o seu perfil. O abastecimento do carro oficial continua disponível.</p></div>';
    else Components.Toast.error('Erro ao carregar registro de KM');
  }
}

function _kmaDiasAtrasRegistro(iso) {
  const a = new Date(dataLocalISO() + 'T12:00:00');
  const b = new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return Math.round((a - b) / 86400000);
}

function pedirCorrecaoKmDia() {
  const r = window._kmRegistroAtual;
  if (!r || typeof kmaPedirCorrecaoDia !== 'function') return;
  kmaPedirCorrecaoDia({ id: r.id, data: _kmDataSel }, r.km_inicial, r.km_final, () => carregarRegistroKm(_kmDataSel));
}

async function registrarKmInicialUI() {
  const km = parseInt(document.getElementById('km-inicial-input').value);
  if (!km) return Components.Toast.error('Informe o KM inicial');

  try {
    await registrarKM({ email_condutor: usuarioAtual.email, data: _kmDataSel || dataLocalISO(), km_inicial: km });
    Components.Toast.success('KM Inicial registrado!');
    carregarRegistroKm(_kmDataSel);
  } catch (e) {
    Components.Toast.error('Erro: ' + e.message);
  }
}

async function registrarKmFinalUI() {
  const km = parseInt(document.getElementById('km-final-input').value);
  if (!km) return Components.Toast.error('Informe o KM final');

  const dia = _kmDataSel || dataLocalISO();
  const registro = await buscarKM_porData(usuarioAtual.email, dia);

  if (!registro) return Components.Toast.error('Nenhum KM inicial neste dia');
  if (km < registro.km_inicial) return Components.Toast.error('KM final não pode ser menor que o inicial');
  // km final já salvo não se altera aqui: vira pedido de correção
  if (registro.km_final) return Components.Toast.error('O dia já foi encerrado. Peça a correção ao admin.');

  try {
    await atualizarKM(registro.id, { km_final: km });
    Components.Toast.success(`KM Final salvo! Total: ${km - registro.km_inicial} km`);
    carregarRegistroKm(_kmDataSel);
  } catch (e) {
    Components.Toast.error('Erro: ' + e.message);
  }
}

async function registrarKmDiaCompletoUI() {
  const ki = parseInt(document.getElementById('km-inicial-input').value);
  const kf = parseInt(document.getElementById('km-final-input').value);
  if (!ki || !kf) return Components.Toast.error('Informe o KM inicial e o final');
  if (kf < ki) return Components.Toast.error('KM final não pode ser menor que o inicial');
  const dia = _kmDataSel || dataLocalISO();
  if (_kmaDiasAtrasRegistro(dia) > 3) return Components.Toast.error('Prazo de 3 dias encerrado. Peça ao admin.');
  try {
    const existente = await buscarKM_porData(usuarioAtual.email, dia);
    if (existente) return Components.Toast.error('Este dia já tem registro.');
    await registrarKM({ email_condutor: usuarioAtual.email, data: dia, km_inicial: ki, km_final: kf });
    Components.Toast.success(`Km do dia salvo! Total: ${kf - ki} km`);
    carregarRegistroKm(dia);
  } catch (e) {
    Components.Toast.error('Erro: ' + e.message);
  }
}

async function carregarHistoricoKm() {
  try {
    const dados = await buscarKM_porPeriodo(usuarioAtual.email, '2020-01-01', dataLocalISO());
    _renderizarGraficoHistoricoKm(dados || []);
  } catch (e) {
    console.warn('Erro ao carregar histórico:', e);
  }
}

// PEDIDO DO USUÁRIO ("nem gerando gráficos"): esta tela não tinha nenhum
// gráfico (só a tabela acima) - km rodado por dia, só os registros já com
// KM final lançado, mesmo padrão do gráfico de Km do Dashboard do Condutor
// (pages/dashboard-condutor.js: _renderizarGraficoKmDashCond).
let _kmPeriodoGrafico = 7;       // 7 (Semana), 30 (Mês) ou 0 (= tudo)
let _kmRegistrosGrafico = [];

function definirPeriodoGraficoKm(n) {
  _kmPeriodoGrafico = n;
  _renderizarGraficoHistoricoKm(_kmRegistrosGrafico);
}

// Tabela do histórico segue o mesmo período escolhido nos botões
// (Semana = últimos 7 dias, Mês = últimos 30 dias, Tudo).
function _renderTabelaHistoricoKm(registros) {
  const tbody = document.getElementById('tb-historico-km');
  if (!tbody) return;
  let lista = (registros || []).slice().sort((a, b) => String(b.data).localeCompare(String(a.data)));
  if (_kmPeriodoGrafico > 0) {
    const [ay, am, ad] = dataLocalISO().split('-').map(Number);
    const ini = new Date(ay, am - 1, ad - (_kmPeriodoGrafico - 1), 12, 0, 0, 0);
    const iniISO = `${ini.getFullYear()}-${String(ini.getMonth() + 1).padStart(2, '0')}-${String(ini.getDate()).padStart(2, '0')}`;
    lista = lista.filter(r => String(r.data) >= iniISO);
  }
  tbody.innerHTML = lista.map(r => `
    <tr>
      <td>${escHtml(formatarDataBR(r.data))}</td>
      <td>${r.km_final ? escHtml(String(Math.round(r.km_final - r.km_inicial))) : '—'} km</td>
    </tr>
  `).join('') || '<tr><td colspan="2" class="text-center text-slate-500">Nenhum registro neste período</td></tr>';
}

function _renderizarGraficoHistoricoKm(registros) {
  _kmRegistrosGrafico = registros || [];
  _renderTabelaHistoricoKm(_kmRegistrosGrafico);
  const canvas = document.getElementById('km-historico-canvas');
  const elChips = document.getElementById('km-chips');
  const elTiles = document.getElementById('km-tiles');
  if (elChips) {
    elChips.innerHTML = [[7, 'Semana'], [30, 'Mês'], [0, 'Tudo']].map(([n, t]) =>
      `<button type="button" onclick="definirPeriodoGraficoKm(${n})" style="padding:6px 14px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid ${n === _kmPeriodoGrafico ? '#1e40af' : '#cbd5e1'};background:${n === _kmPeriodoGrafico ? '#1e40af' : '#fff'};color:${n === _kmPeriodoGrafico ? '#fff' : '#475569'}">${t}</button>`
    ).join('');
  }
  if (!canvas || typeof Chart === 'undefined') return;

  // PEDIDO DO USUÁRIO ("gráficos devem respeitar datas cronologicamente e
  // não momento de registro"): ordena por data.
  const mapa = {};
  (registros || [])
    .filter(r => r.km_final != null && r.km_final !== '')
    .forEach(r => { mapa[r.data] = (mapa[r.data] || 0) + Math.round(r.km_final - r.km_inicial); });
  const datas = Object.keys(mapa).sort();

  // 7 / 30 dias: eixo contínuo (dias sem rodagem aparecem vazios); Tudo: só os dias com registro
  let eixo;
  if (_kmPeriodoGrafico > 0) {
    eixo = [];
    const [ay, am, ad] = dataLocalISO().split('-').map(Number);
    const fim = new Date(ay, am - 1, ad, 12, 0, 0, 0);
    for (let k = _kmPeriodoGrafico - 1; k >= 0; k--) {
      const d = new Date(fim); d.setDate(d.getDate() - k);
      eixo.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }
  } else {
    eixo = datas;
  }
  const valores = eixo.map(d => mapa[d] != null ? mapa[d] : null);
  const comValor = valores.filter(v => v != null && v > 0);
  const total = comValor.reduce((a, b) => a + b, 0);
  const media = comValor.length ? Math.round(total / comValor.length) : 0;
  const maior = comValor.length ? Math.max(...comValor) : 0;

  if (elTiles) {
    elTiles.innerHTML = [[total, 'Total'], [media, 'Média/dia'], [maior, 'Maior dia']].map(([v, t]) =>
      `<div class="rounded-lg border border-slate-200 bg-slate-50 text-center py-2"><div class="text-base font-bold text-slate-800">${v} km</div><div class="text-[11px] text-slate-500">${t}</div></div>`
    ).join('');
  }

  if (_chartHistoricoKm) { _chartHistoricoKm.destroy(); _chartHistoricoKm = null; }
  if (!eixo.length) return;

  const rotularTodos = eixo.length <= 14;
  const plugin = {
    id: 'kmRotulosMedia',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      const meta = chart.getDatasetMeta(0);
      ctx.save();
      if (media > 0) {
        const y = scales.y.getPixelForValue(media);
        ctx.strokeStyle = '#64748b'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(chartArea.left, y); ctx.lineTo(chartArea.right, y); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = '#64748b'; ctx.font = '10px sans-serif'; ctx.textAlign = 'right';
        ctx.fillText('média ' + media, chartArea.right, y - 3);
      }
      ctx.fillStyle = '#1e293b'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      meta.data.forEach((bar, i) => {
        const v = valores[i];
        if (v == null || v <= 0) return;
        if (rotularTodos || v === maior) ctx.fillText(String(v), bar.x, bar.y - 4);
      });
      ctx.restore();
    }
  };

  _chartHistoricoKm = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    plugins: [plugin],
    data: {
      labels: eixo.map(d => d.slice(8, 10) + '/' + d.slice(5, 7)),
      datasets: [{
        label: 'Km rodado',
        data: valores,
        backgroundColor: valores.map(v => v === maior && v > 0 ? '#044AAA' : '#5b8ad6'),
        borderRadius: { topLeft: 4, topRight: 4 },
        borderSkipped: 'bottom',
        categoryPercentage: 0.9,
        barPercentage: 0.85
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 16 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            title: (it) => formatarDataBR(eixo[it[0].dataIndex]),
            label: (it) => it.raw == null ? 'Sem rodagem' : `${it.raw} km`
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, font: { size: 10 } } },
        y: { beginAtZero: true, grid: { color: '#e2e8f0' }, ticks: { font: { size: 10 } } }
      }
    }
  });
}

// Expor globalmente
window.carregarRegistroKm = carregarRegistroKm;
window.definirPeriodoGraficoKm = definirPeriodoGraficoKm;
window.registrarKmInicialUI = registrarKmInicialUI;
window.registrarKmFinalUI = registrarKmFinalUI;
window.registrarKmDiaCompletoUI = registrarKmDiaCompletoUI;
window.selecionarDataRegistroKm = selecionarDataRegistroKm;
window.pedirCorrecaoKmDia = pedirCorrecaoKmDia;
window.registrarKmFinalUI = registrarKmFinalUI;