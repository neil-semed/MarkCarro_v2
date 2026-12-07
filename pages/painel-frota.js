// ============================================================
// MARKCARRO - Etapa 11: Painel da frota (tela inicial do DVTI / secretaria gestora de frota)
// ============================================================
// Só números da frota: veículos por secretaria, designações de hoje e KM do mês.
// Nada de solicitações, viagens, solicitantes ou relatórios das secretarias.

function _pfNum(n) { return Number(n || 0).toLocaleString('pt-BR'); }

async function carregarPainelFrota() {
  const saida = document.getElementById('pf-conteudo');
  if (!saida) return;
  Components.Loading.show(saida);
  try {
    const hoje = diaBrasilia(0);
    const mesIni = hoje.slice(0, 8) + '01';
    const [frota, secs, desig] = await Promise.all([listarFrotaGestao(), listarSecretariasDestino(), listarDesignacoes()]);
    let kmPorSec = null, kmTotal = null, kmAviso = '';
    try {
      const [registros, base] = await Promise.all([listarTodosKM(), frotaBaseKm()]);
      if (registros && registros._erroBridge) kmAviso = 'Não foi possível ler os registros de KM agora. Os números de KM podem estar incompletos.';
      const ag = agregarKmFrota(registros, base, mesIni, hoje);
      kmPorSec = ag.porSec; kmTotal = ag.total;
    } catch (e) { console.error('Painel da frota - KM:', e); kmAviso = 'Não foi possível calcular o KM do mês agora.'; }

    const ativos = (frota || []).filter(v => v.ativo);
    const ativas = (desig || []).filter(d => !d.cancelada && d.data_inicio <= hoje && hoje <= d.data_fim);
    const nomes = new Map((secs || []).map(s => [s.id, s]));
    const linhas = new Map();
    const linha = (id) => { if (!linhas.has(id)) linhas.set(id, { id, veiculos: 0, desig: 0, km: 0 }); return linhas.get(id); };
    (secs || []).forEach(s => linha(s.id));
    ativos.forEach(v => { linha(v.secretaria_id == null ? 'x' : v.secretaria_id).veiculos++; });
    ativas.forEach(d => { linha(d.destino_id).desig++; });
    if (kmPorSec) kmPorSec.forEach((o, k) => { if (k !== 'x') linha(k).km += o.km; });
    const semSec = ativos.filter(v => v.secretaria_id == null).length;
    const rot = (l) => l.id === 'x' ? 'Sem secretaria (frota central)' : ((nomes.get(l.id) && (nomes.get(l.id).sigla + ' - ' + nomes.get(l.id).nome)) || ('Secretaria ' + l.id));
    const lista = [...linhas.values()].filter(l => l.veiculos || l.desig || l.km || l.id !== 'x').sort((a, b) => (b.veiculos - a.veiculos) || String(rot(a)).localeCompare(rot(b), 'pt-BR'));
    const maxV = Math.max(1, ...lista.map(l => l.veiculos)), maxK = Math.max(1, ...lista.map(l => l.km));

    document.getElementById('pf-sub').textContent = `Frota central, dados de ${formatarDataBR(mesIni)} a ${formatarDataBR(hoje)}`;
    saida.innerHTML = `
      <div class="kpi-faixa">
        <div><b class="sn-num">${_pfNum(ativos.length)}</b><span>veículos ativos</span></div>
        <div><b class="sn-num">${_pfNum(semSec)}</b><span>sem secretaria</span></div>
        <div><b class="sn-num">${_pfNum(ativas.length)}</b><span>designações hoje</span></div>
        <div><b class="sn-num">${kmTotal == null ? '–' : _pfNum(kmTotal)}</b><span>km no mês</span></div>
      </div>
      ${kmAviso ? `<p class="text-xs text-amber-700 mb-3">${_frEsc(kmAviso)}</p>` : ''}
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="card p-4 sm:p-6">
          <h3 class="text-base font-semibold text-slate-900 mb-3">Veículos por secretaria</h3>
          <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
            <thead><tr><th class="table-th">Secretaria</th><th class="table-th pf-barra" style="min-width:6rem"></th><th class="table-th">Veículos</th><th class="table-th">Designados hoje</th></tr></thead>
            <tbody>${lista.map(l => `<tr><td class="table-td">${_frEsc(rot(l))}</td><td class="table-td pf-barra"><span class="km-barra" aria-hidden="true"><i style="width:${l.veiculos ? Math.max(4, Math.round(l.veiculos / maxV * 100)) : 0}%"></i></span></td><td class="table-td">${l.veiculos}</td><td class="table-td">${l.desig}</td></tr>`).join('') || '<tr><td class="table-td" colspan="4">Nenhum veículo cadastrado ainda.</td></tr>'}</tbody>
          </table></div>
        </div>
        <div class="card p-4 sm:p-6">
          <h3 class="text-base font-semibold text-slate-900 mb-3">KM do mês por secretaria</h3>
          <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
            <thead><tr><th class="table-th">Secretaria</th><th class="table-th" style="min-width:6rem"></th><th class="table-th">KM</th></tr></thead>
            <tbody>${lista.filter(l => l.km).map(l => `<tr><td class="table-td">${_frEsc(rot(l))}</td><td class="table-td"><span class="km-barra" aria-hidden="true"><i style="width:${Math.max(3, Math.round(l.km / maxK * 100))}%"></i></span></td><td class="table-td">${_pfNum(l.km)}</td></tr>`).join('') || '<tr><td class="table-td" colspan="3">Nenhum KM fechado neste mês.</td></tr>'}</tbody>
          </table></div>
          <p class="text-xs text-slate-500 mt-3">Para ver por veículo ou outro período, abra <b>KM por secretaria e veículo</b>.</p>
        </div>
        <div class="card p-4 sm:p-6 lg:col-span-2">
          <h3 class="text-base font-semibold text-slate-900 mb-3">Designações de hoje</h3>
          <div class="table-container" style="overflow-x:auto;"><table class="w-full text-sm" style="border-collapse:collapse;">
            <thead><tr><th class="table-th">Condutor</th><th class="table-th">De</th><th class="table-th">Para</th><th class="table-th">Veículo</th><th class="table-th">Até</th></tr></thead>
            <tbody>${ativas.map(d => `<tr><td class="table-td">${_frEsc(d.condutor_nome)}</td><td class="table-td">${_frEsc(d.origem_sigla)}</td><td class="table-td">${_frEsc(d.destino_sigla)}</td><td class="table-td">${_frEsc(d.veiculo_placa || '–')}</td><td class="table-td">${formatarDataBR(d.data_fim)}</td></tr>`).join('') || '<tr><td class="table-td" colspan="5">Nenhuma designação ativa hoje.</td></tr>'}</tbody>
          </table></div>
        </div>
      </div>`;
  } catch (e) {
    console.error('Erro ao carregar o painel da frota:', e);
    saida.innerHTML = `<div class="card p-6 text-sm text-red-600">Não foi possível carregar o painel da frota.<br><span class="text-xs text-slate-500">${_frEsc(e.message || '')}</span><br><button class="btn-outline text-xs py-1.5 px-2.5 mt-2" onclick="carregarPainelFrota()">Tentar de novo</button></div>`;
  }
}
window.carregarPainelFrota = carregarPainelFrota;
