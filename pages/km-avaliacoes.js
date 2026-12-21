// ============================================================
// MARKCARRO - Km por viagem, correção de km e avaliações
// ============================================================
// Telas do motorista e do solicitante. Regras combinadas:
//  - o km do DIA (entrada / encerramento) continua no registro único
//    compartilhado com o Bora Lá (registrarKM / atualizarKM / buscarKM_porData);
//  - o km de cada VIAGEM (trecho ida/volta) fica em km_viagens (SQL 15);
//  - km salvo não se edita: o motorista pede correção em até 2 dias e o
//    admin decide; depois de 3 dias só o admin lança km;
//  - avaliação: 1 a 5 estrelas, identificada, sem edição, prazo de 3 dias
//    depois da conclusão; nunca trava o lançamento de km.
// Todo texto vindo do banco passa por escHtml. Botões usam data-kma e um
// único ouvinte de clique (sem dados do banco dentro de onclick).
// ============================================================

const KMA_TAGS = {
  // quem avalia -> opções de ocorrência
  solicitante: ['Pontual', 'Atencioso', 'Direção segura', 'Veículo limpo', 'Atrasou', 'Direção brusca', 'Veículo sujo'],
  motorista: ['Pontual', 'Educado', 'Local de embarque correto', 'Atrasou', 'Mudou o trajeto', 'Endereço incorreto']
};

let _kmaPainel = { ok: false, linhas: [], dia: null, data: null };
let _kmaEstadoSol = {};      // 'solId|trecho' -> linha de km_viagens (+ minha_avaliacao)
let _kmaReg = [];            // objetos referenciados por índice nos botões
let _kmaCtx = null;          // contexto da folha aberta
let _kmaOv = null;           // overlay da folha aberta
let _kmaMinhas = null;       // cache de "Minhas avaliações"

// ---------- utilidades ----------
function _kmaNum(v) {
  const n = parseInt(String(v == null ? '' : v).replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}
function _kmaRef(obj) { _kmaReg.push(obj); return _kmaReg.length - 1; }
function _kmaDiasAtras(dataISO) {
  if (!dataISO) return 999;
  const a = new Date(dataLocalISO() + 'T12:00:00');
  const b = new Date(String(dataISO).slice(0, 10) + 'T12:00:00');
  return Math.round((a - b) / 86400000);
}
function _kmaEstrelasTxt(n) {
  n = Math.max(0, Math.min(5, Number(n) || 0));
  return `<span class="kma-estrelas" role="img" aria-label="${n} de 5 estrelas">${'★'.repeat(n)}<span class="kma-estrela-vazia">${'★'.repeat(5 - n)}</span></span>`;
}
function _kmaMsg(e) { return (e && (e.message || e.error_description)) || 'Não foi possível concluir. Tente de novo.'; }
function _kmaTrechoTxt(t) { return t === 'volta' ? 'Volta' : 'Ida'; }

function _kmaFechar() { if (_kmaOv) { Components.Modal.close(_kmaOv); _kmaOv = null; } _kmaCtx = null; }

function _kmaFolha(titulo, corpo, rodape, largura) {
  if (_kmaOv) { Components.Modal.close(_kmaOv); _kmaOv = null; }
  _kmaOv = Components.Modal.show(corpo, { title: escHtml(titulo), footer: rodape || '', maxWidth: largura || '26rem' });
  const foco = _kmaOv.querySelector('input,textarea');
  if (foco) setTimeout(() => foco.focus(), 50);
}

// ---------- RPCs ----------
const kmaApi = {
  doDia: (d) => _rpcEtapa3('km_viagens_do_dia', { p_data: d }),
  estado: (ids) => _rpcEtapa3('estado_viagens', { p_ids: ids }),
  iniciar: (sol, tr, ki) => _rpcEtapa3('iniciar_viagem_km', { p_solicitacao: sol, p_trecho: tr, p_km_inicial: ki }),
  concluir: (sol, tr, kf) => _rpcEtapa3('concluir_viagem_km', { p_solicitacao: sol, p_trecho: tr, p_km_final: kf }),
  pedirCorrecao: (p) => _rpcEtapa3('pedir_correcao_km', p),
  minhasCorrecoes: () => _rpcEtapa3('minhas_correcoes_km'),
  avaliar: (sol, tr, est, tags, com) => _rpcEtapa3('avaliar_viagem', { p_solicitacao: sol, p_trecho: tr, p_estrelas: est, p_tags: tags, p_comentario: com }),
  pendentes: () => _rpcEtapa3('avaliacoes_pendentes'),
  minhas: () => _rpcEtapa3('minhas_avaliacoes'),
  doSetor: () => _rpcEtapa3('avaliacoes_do_setor'),
  souResp: () => _rpcEtapa3('sou_responsavel_de_setor'),
  inicio: () => _rpcEtapa3('inicio_km_avaliacoes')
};
window.kmaApi = kmaApi;

// ---------- trechos do motorista numa solicitação ----------
function kmaTrechosDoMotorista(s, email) {
  const ida = mesmoEmail(s.condutor_ida, email);
  const volta = mesmoEmail(s.condutor_volta, email);
  const t = [];
  if (ida) t.push('ida');
  // mesmo motorista sem horário de retorno: não há volta separada
  if (volta && !(ida && !s.hora_retorno)) t.push('volta');
  return t;
}

// ============================================================
// PAINEL DO DIA (motorista)
// ============================================================
async function kmaCarregarEstadoPainel(hojeISO) {
  _kmaPainel = { ok: false, linhas: [], dia: null, data: hojeISO };
  try {
    const [linhas, dia] = await Promise.all([
      kmaApi.doDia(hojeISO),
      buscarKM_porData(usuarioAtual.email, hojeISO).catch(() => null)
    ]);
    let lista = linhas || [];
    // km_viagens_do_dia não traz a avaliação; estado_viagens traz (minha_avaliacao e prazo)
    if (lista.length) {
      try {
        const est = await kmaApi.estado(Array.from(new Set(lista.map(k => String(k.solicitacao_id)))));
        const mapa = {};
        (est || []).forEach(e => { mapa[e.solicitacao_id + '|' + e.trecho] = e; });
        lista = lista.map(k => Object.assign({}, k, mapa[k.solicitacao_id + '|' + k.trecho] || {}));
      } catch (e2) { console.warn('Estado das avaliações indisponível:', e2); }
    }
    _kmaPainel = { ok: true, linhas: lista, dia: dia || null, data: hojeISO };
  } catch (e) {
    console.warn('Km por viagem indisponível:', e);
  }
}

function _kmaLinhaPainel(sol, trecho) {
  return _kmaPainel.linhas.find(k => String(k.solicitacao_id) === String(sol) && k.trecho === trecho);
}

function _kmaSugestaoInicial() {
  const concl = _kmaPainel.linhas.filter(k => k.concluido_em && k.km_final != null)
    .sort((a, b) => String(a.concluido_em).localeCompare(String(b.concluido_em)));
  if (concl.length) return concl[concl.length - 1].km_final;
  const d = _kmaPainel.dia;
  if (d) return d.km_final != null && d.km_final !== '' ? d.km_final : d.km_inicial;
  return null;
}

function kmaRenderizarSlotsPainel() {
  if (!_kmaPainel.ok) return;
  document.querySelectorAll('#lista-painel-dia .kma-slot').forEach(slot => {
    const sol = slot.getAttribute('data-sol');
    const s = (typeof cachePainelDiaHoje !== 'undefined' ? cachePainelDiaHoje : []).find(x => String(x.id) === sol);
    if (!s || s.status !== 'Confirmada') { slot.innerHTML = ''; return; }
    const trechos = kmaTrechosDoMotorista(s, usuarioAtual.email);
    slot.innerHTML = trechos.map(t => _kmaHtmlTrechoMotorista(s, t, trechos.length > 1)).join('');
  });
}

function _kmaHtmlTrechoMotorista(s, trecho, rotular) {
  const k = _kmaLinhaPainel(s.id, trecho);
  const rot = rotular ? `<span class="kma-rot">${_kmaTrechoTxt(trecho)}</span> ` : '';
  const r = (extra) => _kmaRef(Object.assign({ sol: String(s.id), trecho }, extra || {}));
  if (!k) {
    return `<div class="kma-bloco">${rot}<span class="kma-txt">Km da viagem não iniciado</span>
      <button type="button" class="btn-primary text-xs py-2 px-3" data-kma="iniciar" data-r="${r()}">Iniciar viagem</button></div>`;
  }
  if (!k.concluido_em) {
    return `<div class="kma-bloco">${rot}<span class="kma-txt">Em andamento, km inicial ${escHtml(String(k.km_inicial))}</span>
      <button type="button" class="btn-success text-xs py-2 px-3" data-kma="concluir" data-r="${r({ ki: k.km_inicial })}">Concluir viagem</button></div>`;
  }
  const rodou = (k.km_final != null && k.km_inicial != null) ? k.km_final - k.km_inicial : null;
  const dentro = _kmaDiasAtras(k.data_viagem) <= 2;
  let aval;
  if (k.minha_avaliacao) aval = `<span class="kma-txt">Você avaliou ${_kmaEstrelasTxt(k.minha_avaliacao)}</span>`;
  else if (k.prazo_avaliacao && new Date(k.prazo_avaliacao) > new Date()) {
    aval = `<button type="button" class="btn-outline text-xs py-2 px-3" data-kma="avaliar" data-r="${r({ papel: 'motorista', nome: s.nome_ext || nomeSolicitante(s) })}">Avaliar solicitante</button>`;
  } else aval = '<span class="kma-txt">Sem avaliação</span>';
  return `<div class="kma-bloco kma-ok">${rot}<span class="kma-txt">Concluída, ${escHtml(String(k.km_inicial))} a ${escHtml(String(k.km_final))}${rodou != null ? ` (${rodou} km)` : ''}</span>
      ${aval}
      ${dentro ? `<button type="button" class="kma-link" data-kma="correcao" data-r="${r({ alvo: 'viagem', kmId: k.id, data: k.data_viagem, ki: k.km_inicial, kf: k.km_final })}">Pedir correção</button>` : ''}</div>`;
}

// Resumo do dia no topo do painel (substitui o texto simples de antes)
async function kmaAtualizarResumoDia(hojeISO) {
  const el = document.getElementById('painel-dia-km-status');
  if (!el || !usuarioAtual) return;
  let reg = null;
  try { reg = _kmaPainel.ok ? _kmaPainel.dia : await buscarKM_porData(usuarioAtual.email, hojeISO); }
  catch (e) { el.classList.add('hidden'); return; }
  const emAndamento = _kmaPainel.linhas.some(k => !k.concluido_em);
  const r = (extra) => _kmaRef(Object.assign({ data: hojeISO }, extra || {}));
  let html, cls;
  if (!reg) {
    cls = 'text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3';
    html = `<div class="kma-resumo"><span>Km do dia: sem entrada registrada.</span>
      <button type="button" class="btn-primary text-xs py-2 px-3" data-kma="dia-inicio" data-r="${r()}">Registrar km inicial</button></div>`;
  } else if (reg.km_final == null || reg.km_final === '') {
    cls = 'text-sm text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 mb-3';
    html = `<div class="kma-resumo"><span>Km do dia: entrada ${escHtml(String(reg.km_inicial))}. Falta o km final.</span>
      <button type="button" class="btn-success text-xs py-2 px-3" data-kma="dia-fim" data-r="${r({ reg, aberta: emAndamento })}">Encerrar o dia</button></div>`;
  } else {
    cls = 'text-sm text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-3';
    html = `<div class="kma-resumo"><span>Dia encerrado: ${escHtml(String(reg.km_inicial))} a ${escHtml(String(reg.km_final))} (${reg.km_final - reg.km_inicial} km).</span>
      <button type="button" class="kma-link" data-kma="correcao" data-r="${r({ alvo: 'dia', reg, ki: reg.km_inicial, kf: reg.km_final })}">Pedir correção</button></div>`;
  }
  el.className = cls;
  el.innerHTML = html;
}

// ---------- folhas: iniciar / concluir ----------
function _kmaAbrirIniciar(c) {
  const sug = _kmaSugestaoInicial();
  _kmaCtx = { tipo: 'iniciar', sol: c.sol, trecho: c.trecho };
  _kmaFolha(`Iniciar viagem (${_kmaTrechoTxt(c.trecho).toLowerCase()})`,
    `<label class="block text-sm font-medium text-slate-700 mb-1" for="kma-ki">Km inicial do veículo</label>
     <input id="kma-ki" type="number" inputmode="numeric" class="input-field" value="${sug != null ? escHtml(String(sug)) : ''}" placeholder="Ex: 12350">
     <p class="text-xs text-slate-500 mt-2">${sug != null ? `Sugestão: ${escHtml(String(sug))}. Altere se o painel marcar outro valor. ` : ''}Conte o trajeto até o embarque.</p>`,
    `<button type="button" class="btn-outline" data-kma="fechar">Cancelar</button><button type="button" class="btn-primary" data-kma="ok">Iniciar viagem</button>`);
}

function _kmaAbrirConcluir(c) {
  _kmaCtx = { tipo: 'concluir', sol: c.sol, trecho: c.trecho, ki: c.ki };
  _kmaFolha(`Concluir viagem (${_kmaTrechoTxt(c.trecho).toLowerCase()})`,
    `<p class="text-sm text-slate-600 mb-2">Km inicial: ${escHtml(String(c.ki))}</p>
     <label class="block text-sm font-medium text-slate-700 mb-1" for="kma-kf">Km final do veículo</label>
     <input id="kma-kf" type="number" inputmode="numeric" class="input-field" placeholder="Ex: 12390">`,
    `<button type="button" class="btn-outline" data-kma="fechar">Cancelar</button><button type="button" class="btn-success" data-kma="ok">Concluir viagem</button>`);
}

function _kmaAbrirUltima(ki, kf) {
  _kmaCtx = { tipo: 'ultima', ki, kf };
  _kmaFolha('Última viagem do dia?',
    `<p class="text-sm text-slate-700">Se for a última, o km final ${escHtml(String(kf))} também encerra o dia.</p>`,
    `<button type="button" class="btn-outline" data-kma="ultima-nao">Não</button><button type="button" class="btn-primary" data-kma="ultima-sim">Sim, encerrar o dia</button>`);
}

async function _kmaAplicarFimDia(kf, kiViagem) {
  const hoje = dataLocalISO();
  const reg = await buscarKM_porData(usuarioAtual.email, hoje);
  if (reg) {
    if (kf < reg.km_inicial) throw new Error(`O km final não pode ser menor que o km inicial do dia (${reg.km_inicial}).`);
    await atualizarKM(reg.id, { km_final: kf });
  } else {
    await registrarKM({ email_condutor: usuarioAtual.email, data: hoje, km_inicial: kiViagem, km_final: kf });
  }
}

// ---------- folhas: dia ----------
function _kmaAbrirDiaInicio() {
  _kmaCtx = { tipo: 'dia-inicio' };
  _kmaFolha('Km inicial do dia',
    `<label class="block text-sm font-medium text-slate-700 mb-1" for="kma-ki">Km inicial do veículo</label>
     <input id="kma-ki" type="number" inputmode="numeric" class="input-field" placeholder="Ex: 12350">`,
    `<button type="button" class="btn-outline" data-kma="fechar">Cancelar</button><button type="button" class="btn-primary" data-kma="ok">Salvar</button>`);
}
function _kmaAbrirDiaFim(c) {
  if (c.aberta) { Components.Toast.error('Conclua a viagem em andamento antes de encerrar o dia.'); return; }
  _kmaCtx = { tipo: 'dia-fim', reg: c.reg };
  _kmaFolha('Encerrar o dia',
    `<p class="text-sm text-slate-600 mb-2">Km inicial do dia: ${escHtml(String(c.reg.km_inicial))}</p>
     <label class="block text-sm font-medium text-slate-700 mb-1" for="kma-kf">Km final do veículo</label>
     <input id="kma-kf" type="number" inputmode="numeric" class="input-field" placeholder="Ex: 12480">`,
    `<button type="button" class="btn-outline" data-kma="fechar">Cancelar</button><button type="button" class="btn-success" data-kma="ok">Encerrar o dia</button>`);
}

// ---------- folha: pedido de correção ----------
function _kmaAbrirCorrecao(c) {
  const dia = c.alvo === 'dia';
  const data = dia ? c.reg.data || _kmaPainel.data || dataLocalISO() : c.data;
  _kmaCtx = { tipo: 'correcao', alvo: c.alvo, kmId: c.kmId, regId: dia ? c.reg.id : null, data: String(data).slice(0, 10), ki0: c.ki, kf0: c.kf, depois: c.depois };
  _kmaFolha(dia ? 'Pedir correção do km do dia' : 'Pedir correção do km da viagem',
    `<p class="text-sm text-slate-600 mb-3">Salvo: ${escHtml(String(c.ki))} a ${escHtml(String(c.kf))}. O admin analisa o pedido e você recebe o resultado em Alertas.</p>
     <div class="grid grid-cols-2 gap-2 mb-3">
       <div><label class="block text-sm font-medium text-slate-700 mb-1" for="kma-ki">Km inicial correto</label>
         <input id="kma-ki" type="number" inputmode="numeric" class="input-field" value="${escHtml(String(c.ki))}"></div>
       <div><label class="block text-sm font-medium text-slate-700 mb-1" for="kma-kf">Km final correto</label>
         <input id="kma-kf" type="number" inputmode="numeric" class="input-field" value="${escHtml(String(c.kf))}"></div>
     </div>
     <label class="block text-sm font-medium text-slate-700 mb-1" for="kma-motivo">Motivo</label>
     <textarea id="kma-motivo" rows="3" maxlength="300" class="input-field" placeholder="O que foi digitado errado"></textarea>`,
    `<button type="button" class="btn-outline" data-kma="fechar">Cancelar</button><button type="button" class="btn-primary" data-kma="ok">Enviar pedido</button>`);
}

// ---------- folha: avaliação ----------
function _kmaAbrirAvaliar(c) {
  const papel = c.papel === 'motorista' ? 'motorista' : 'solicitante';
  _kmaCtx = { tipo: 'avaliar', sol: c.sol, trecho: c.trecho, papel, estrelas: 0, tags: new Set(), depois: c.depois };
  const alvo = papel === 'solicitante' ? 'o motorista' : 'o solicitante';
  const estrelas = [1, 2, 3, 4, 5].map(n =>
    `<button type="button" class="kma-estrela-btn" data-kma="estrela" data-n="${n}" aria-label="${n} estrela${n > 1 ? 's' : ''}" aria-pressed="false">★</button>`).join('');
  const tags = KMA_TAGS[papel].map((t, i) =>
    `<button type="button" class="kma-tag" data-kma="tag" data-i="${i}" aria-pressed="false">${escHtml(t)}</button>`).join('');
  _kmaFolha(`Avaliar ${alvo}`,
    `<p class="text-sm text-slate-700 mb-1">${escHtml(c.nome || '')}</p>
     <p class="text-xs text-slate-500 mb-3">${_kmaTrechoTxt(c.trecho)}. A avaliação mostra seu nome e não pode ser editada nem apagada.</p>
     <div class="kma-estrelas-linha mb-3" role="group" aria-label="Nota">${estrelas}</div>
     <div class="flex flex-wrap gap-2 mb-3">${tags}</div>
     <label class="block text-sm font-medium text-slate-700 mb-1" for="kma-com">Comentário (opcional)</label>
     <textarea id="kma-com" rows="3" maxlength="500" class="input-field"></textarea>`,
    `<button type="button" class="btn-outline" data-kma="fechar">Avaliar depois</button><button type="button" class="btn-primary" data-kma="ok">Enviar avaliação</button>`);
}

// ---------- confirmar (dispatcher das folhas) ----------
async function _kmaConfirmar() {
  const c = _kmaCtx;
  if (!c) return;
  const btn = _kmaOv && _kmaOv.querySelector('[data-kma="ok"]');
  if (btn) btn.disabled = true;
  const reabilita = () => { if (btn) btn.disabled = false; };
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  try {
    if (c.tipo === 'iniciar') {
      const ki = _kmaNum(val('kma-ki'));
      if (ki == null) { Components.Toast.error('Informe o km inicial.'); return reabilita(); }
      await kmaApi.iniciar(c.sol, c.trecho, ki);
      // dia: sem entrada vira a entrada; dia encerrado é reaberto
      try {
        const hoje = dataLocalISO();
        const reg = await buscarKM_porData(usuarioAtual.email, hoje);
        if (!reg) await registrarKM({ email_condutor: usuarioAtual.email, data: hoje, km_inicial: ki });
        else if (reg.km_final != null && reg.km_final !== '') await atualizarKM(reg.id, { km_final: null });
      } catch (e2) { console.warn('Km do dia não atualizado:', e2); Components.Toast.error('Viagem iniciada, mas o km do dia não foi atualizado. Confira em Registro de KM.'); }
      _kmaFechar();
      Components.Toast.success('Viagem iniciada');
      carregarPainelDoDia();
    } else if (c.tipo === 'concluir') {
      const kf = _kmaNum(val('kma-kf'));
      if (kf == null) { Components.Toast.error('Informe o km final.'); return reabilita(); }
      if (kf < c.ki) { Components.Toast.error(`O km final não pode ser menor que o inicial (${c.ki}).`); return reabilita(); }
      await kmaApi.concluir(c.sol, c.trecho, kf);
      Components.Toast.success('Viagem concluída');
      carregarPainelDoDia();
      _kmaAbrirUltima(c.ki, kf);
    } else if (c.tipo === 'dia-inicio') {
      const ki = _kmaNum(val('kma-ki'));
      if (ki == null) { Components.Toast.error('Informe o km inicial.'); return reabilita(); }
      await registrarKM({ email_condutor: usuarioAtual.email, data: dataLocalISO(), km_inicial: ki });
      _kmaFechar(); Components.Toast.success('Km inicial salvo'); carregarPainelDoDia();
    } else if (c.tipo === 'dia-fim') {
      const kf = _kmaNum(val('kma-kf'));
      if (kf == null) { Components.Toast.error('Informe o km final.'); return reabilita(); }
      if (kf < c.reg.km_inicial) { Components.Toast.error(`O km final não pode ser menor que o inicial (${c.reg.km_inicial}).`); return reabilita(); }
      await atualizarKM(c.reg.id, { km_final: kf });
      _kmaFechar(); Components.Toast.success(`Dia encerrado: ${kf - c.reg.km_inicial} km`); carregarPainelDoDia();
    } else if (c.tipo === 'correcao') {
      const ki = _kmaNum(val('kma-ki')), kf = _kmaNum(val('kma-kf')), motivo = val('kma-motivo').trim();
      if (ki == null || kf == null || kf < ki) { Components.Toast.error('Confira os km informados.'); return reabilita(); }
      if (motivo.length < 5) { Components.Toast.error('Explique o motivo da correção.'); return reabilita(); }
      await kmaApi.pedirCorrecao({
        p_tipo: c.alvo, p_ref: c.alvo === 'dia' ? String(c.regId) : String(c.kmId), p_data: c.data,
        p_km_inicial: ki, p_km_final: kf, p_antes_inicial: c.ki0, p_antes_final: c.kf0, p_motivo: motivo
      });
      const depois = c.depois;
      _kmaFechar(); Components.Toast.success('Pedido enviado ao admin');
      if (typeof depois === 'function') depois(); else _kmaRecarregarTela();
    } else if (c.tipo === 'avaliar') {
      if (!c.estrelas) { Components.Toast.error('Escolha de 1 a 5 estrelas.'); return reabilita(); }
      const tags = Array.from(c.tags).map(i => KMA_TAGS[c.papel][i]).filter(Boolean);
      await kmaApi.avaliar(c.sol, c.trecho, c.estrelas, tags, val('kma-com').trim());
      const depois = c.depois;
      _kmaFechar(); Components.Toast.success('Avaliação enviada');
      if (typeof depois === 'function') depois(); else _kmaRecarregarTela();
    } else if (c.tipo === 'retro') {
      const ki = c.ki != null ? c.ki : _kmaNum(val('kma-ki')), kf = _kmaNum(val('kma-kf'));
      if (ki == null || kf == null || kf < ki) { Components.Toast.error('Confira os km informados.'); return reabilita(); }
      if (c.ki == null) await kmaApi.iniciar(c.sol, c.trecho, ki);
      await kmaApi.concluir(c.sol, c.trecho, kf);
      _kmaFechar(); Components.Toast.success('Km da viagem salvo'); _kmaRecarregarTela();
    }
  } catch (e) {
    console.warn('Km/avaliação:', e);
    Components.Toast.error(_kmaMsg(e));
    reabilita();
  }
}

function _kmaRecarregarTela() {
  const vis = (id) => { const el = document.getElementById(id); return el && !el.classList.contains('hidden'); };
  if (vis('tela-painel-dia') && typeof carregarPainelDoDia === 'function') carregarPainelDoDia();
  else if (vis('tela-notificacoes') && typeof carregarTelaNotificacoes === 'function') carregarTelaNotificacoes();
  else if (vis('tela-minhas-solicitacoes') && typeof carregarMinhasSolicitacoes === 'function') carregarMinhasSolicitacoes();
  else if (vis('tela-registro-km') && typeof carregarRegistroKm === 'function') carregarRegistroKm();
}

// ---------- ouvinte único de clique ----------
document.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-kma]');
  if (!el) return;
  const acao = el.getAttribute('data-kma');
  const c = _kmaReg[Number(el.getAttribute('data-r'))] || {};
  switch (acao) {
    case 'iniciar': _kmaAbrirIniciar(c); break;
    case 'concluir': _kmaAbrirConcluir(c); break;
    case 'dia-inicio': _kmaAbrirDiaInicio(); break;
    case 'dia-fim': _kmaAbrirDiaFim(c); break;
    case 'correcao': _kmaAbrirCorrecao(c); break;
    case 'avaliar': _kmaAbrirAvaliar(c); break;
    case 'retro': _kmaAbrirRetro(c); break;
    case 'ok': _kmaConfirmar(); break;
    case 'fechar': _kmaFechar(); break;
    case 'ultima-nao': _kmaFechar(); break;
    case 'ultima-sim': {
      const ctx = _kmaCtx; _kmaFechar();
      if (ctx) _kmaAplicarFimDia(ctx.kf, ctx.ki)
        .then(() => { Components.Toast.success('Dia encerrado'); carregarPainelDoDia(); })
        .catch(e => Components.Toast.error(_kmaMsg(e)));
      break;
    }
    case 'estrela': {
      if (!_kmaCtx || _kmaCtx.tipo !== 'avaliar') break;
      const n = Number(el.getAttribute('data-n'));
      _kmaCtx.estrelas = n;
      el.parentNode.querySelectorAll('.kma-estrela-btn').forEach(b => {
        const on = Number(b.getAttribute('data-n')) <= n;
        b.classList.toggle('kma-on', on); b.setAttribute('aria-pressed', String(Number(b.getAttribute('data-n')) === n));
      });
      break;
    }
    case 'tag': {
      if (!_kmaCtx || _kmaCtx.tipo !== 'avaliar') break;
      const i = Number(el.getAttribute('data-i'));
      if (_kmaCtx.tags.has(i)) _kmaCtx.tags.delete(i); else _kmaCtx.tags.add(i);
      el.classList.toggle('kma-on', _kmaCtx.tags.has(i)); el.setAttribute('aria-pressed', String(_kmaCtx.tags.has(i)));
      break;
    }
    case 'minhas': kmaAbrirMinhasAvaliacoes(); break;
    case 'aba-minhas': _kmaRenderMinhas(el.getAttribute('data-a')); break;
    default: break;
  }
});

// ============================================================
// LANÇAMENTO DENTRO DE 3 DIAS (viagens de dias anteriores)
// ============================================================
function _kmaAbrirRetro(c) {
  _kmaCtx = { tipo: 'retro', sol: c.sol, trecho: c.trecho, ki: c.ki != null ? c.ki : null };
  const campoKi = c.ki != null
    ? `<p class="text-sm text-slate-600 mb-2">Km inicial: ${escHtml(String(c.ki))}</p>`
    : `<label class="block text-sm font-medium text-slate-700 mb-1" for="kma-ki">Km inicial do veículo</label>
       <input id="kma-ki" type="number" inputmode="numeric" class="input-field mb-3" placeholder="Ex: 12350">`;
  _kmaFolha(`Lançar km (${_kmaTrechoTxt(c.trecho).toLowerCase()}, ${formatarDataBR(c.data)})`,
    `${campoKi}<label class="block text-sm font-medium text-slate-700 mb-1" for="kma-kf">Km final do veículo</label>
     <input id="kma-kf" type="number" inputmode="numeric" class="input-field" placeholder="Ex: 12390">
     <p class="text-xs text-slate-500 mt-2">Prazo de 3 dias depois da viagem. Depois disso, só o admin lança.</p>`,
    `<button type="button" class="btn-outline" data-kma="fechar">Cancelar</button><button type="button" class="btn-primary" data-kma="ok">Salvar km</button>`);
}

// ============================================================
// ALERTAS (avaliações a fazer, km a lançar, pedidos de correção)
// ============================================================
async function kmaCarregarAlertas() {
  const box = document.getElementById('kma-alertas');
  if (!box || !usuarioAtual) return;
  box.innerHTML = '';
  const ehCond = (usuarioAtual.tipo || '').toLowerCase() === 'condutor';
  const [pend, corr, kmPend] = await Promise.allSettled([
    kmaApi.pendentes(), ehCond ? kmaApi.minhasCorrecoes() : Promise.resolve([]), ehCond ? _kmaKmPendentesMotorista() : Promise.resolve([])
  ]);
  const partes = [];
  const lp = pend.status === 'fulfilled' ? (pend.value || []) : [];
  if (lp.length) {
    partes.push(`<div class="kma-caixa"><p class="kma-caixa-t">Avaliações para fazer (${lp.length})</p>` + lp.map(p => {
      const rot = p.aviso === 3 ? 'Último dia' : p.aviso === 2 ? 'Lembrete' : 'Nova';
      const i = _kmaRef({ sol: String(p.solicitacao_id), trecho: p.trecho, papel: p.papel, nome: p.avaliado_nome });
      return `<div class="kma-linha"><div><p class="text-sm text-slate-900">${p.papel === 'solicitante' ? 'Motorista' : 'Solicitante'}: ${escHtml(p.avaliado_nome || '')}</p>
        <p class="text-xs text-slate-500">${_kmaTrechoTxt(p.trecho)} de ${escHtml(formatarDataBR(p.data_viagem))}, até ${escHtml(formatarDataBR(String(p.prazo).slice(0, 10)))}</p></div>
        <div class="flex items-center gap-2"><span class="kma-selo ${p.aviso === 3 ? 'kma-selo-ur' : ''}">${rot}</span>
        <button type="button" class="btn-outline text-xs py-2 px-3" data-kma="avaliar" data-r="${i}">Avaliar</button></div></div>`;
    }).join('') + '</div>');
  }
  const lk = kmPend.status === 'fulfilled' ? (kmPend.value || []) : [];
  if (lk.length) {
    partes.push(`<div class="kma-caixa"><p class="kma-caixa-t">Km de viagens para lançar (${lk.length})</p>` + lk.map(k => {
      const i = _kmaRef({ sol: String(k.solicitacao_id), trecho: k.trecho, data: k.data_viagem, ki: k.km_inicial != null ? k.km_inicial : null });
      const falta = Math.max(0, 3 - _kmaDiasAtras(k.data_viagem));
      return `<div class="kma-linha"><div><p class="text-sm text-slate-900">${_kmaTrechoTxt(k.trecho)}: ${escHtml(k.origem || '')} para ${escHtml(k.destino || '')}</p>
        <p class="text-xs text-slate-500">${escHtml(formatarDataBR(k.data_viagem))}, ${falta > 0 ? `prazo termina em ${falta} dia${falta > 1 ? 's' : ''}` : 'último dia do prazo'}</p></div>
        <button type="button" class="btn-primary text-xs py-2 px-3" data-kma="retro" data-r="${i}">Lançar km</button></div>`;
    }).join('') + '</div>');
  }
  const lc = (corr.status === 'fulfilled' ? (corr.value || []) : []).filter(c => c.status === 'pendente');
  if (lc.length) {
    partes.push(`<div class="kma-caixa"><p class="kma-caixa-t">Pedidos de correção aguardando o admin (${lc.length})</p>` + lc.map(c =>
      `<div class="kma-linha"><div><p class="text-sm text-slate-900">${c.tipo === 'dia' ? 'Km do dia' : 'Km da viagem'} de ${escHtml(formatarDataBR(c.data_ref))}</p>
       <p class="text-xs text-slate-500">${escHtml(String(c.km_inicial_antes))} a ${escHtml(String(c.km_final_antes))} para ${escHtml(String(c.km_inicial_novo))} a ${escHtml(String(c.km_final_novo))}</p></div>
       <span class="kma-selo">Em análise</span></div>`).join('') + '</div>');
  }
  box.innerHTML = partes.join('');
}

// viagens dos últimos 3 dias em que sou motorista e ainda não concluí o km
async function _kmaKmPendentesMotorista() {
  const [lista, inicio] = await Promise.all([buscarSolicitacoesPorCondutor(usuarioAtual.email), kmaApi.inicio().catch(() => null)]);
  const hoje = dataLocalISO();
  const alvo = (lista || []).filter(s => s.status === 'Confirmada' && s.data_viagem < hoje && _kmaDiasAtras(s.data_viagem) <= 3
    && (!inicio || s.data_viagem >= String(inicio).slice(0, 10)));
  if (!alvo.length) return [];
  const est = await kmaApi.estado(alvo.map(s => String(s.id)));
  const mapa = {};
  (est || []).forEach(k => { mapa[k.solicitacao_id + '|' + k.trecho] = k; });
  const out = [];
  alvo.forEach(s => {
    kmaTrechosDoMotorista(s, usuarioAtual.email).forEach(t => {
      const k = mapa[String(s.id) + '|' + t];
      if (k && k.concluido_em) return;
      out.push({ solicitacao_id: String(s.id), trecho: t, data_viagem: s.data_viagem, origem: s.origem, destino: s.destino, km_inicial: k ? k.km_inicial : null });
    });
  });
  return out.sort((a, b) => String(a.data_viagem).localeCompare(String(b.data_viagem)));
}

// contador usado nos dashboards ("Minhas avaliações" + pendentes)
async function kmaAtualizarBotoesAvaliacoes() {
  try {
    const p = await kmaApi.pendentes();
    const n = (p || []).length;
    document.querySelectorAll('[data-kma-contador]').forEach(el => {
      el.textContent = n ? String(n) : '';
      el.classList.toggle('hidden', !n);
    });
  } catch (e) { /* recurso ainda não instalado: botão segue sem contador */ }
}

// ============================================================
// MINHAS AVALIAÇÕES (folha sobre a tela)
// ============================================================
async function kmaAbrirMinhasAvaliacoes() {
  _kmaFolha('Minhas avaliações', '<div class="text-sm text-slate-500 py-6 text-center">Carregando...</div>', '', '34rem');
  try {
    const [m, resp] = await Promise.all([kmaApi.minhas(), kmaApi.souResp().catch(() => false)]);
    _kmaMinhas = { recebidas: (m && m.recebidas) || [], enviadas: (m && m.enviadas) || [], resp: !!resp, setor: null };
    if (_kmaMinhas.resp) { try { _kmaMinhas.setor = await kmaApi.doSetor(); } catch (e) { _kmaMinhas.setor = []; } }
    _kmaRenderMinhas('recebidas');
  } catch (e) {
    const corpo = _kmaOv && _kmaOv.querySelector('.p-4:not(.border-b)');
    if (corpo) corpo.innerHTML = '<p class="text-sm text-red-600 py-6 text-center">Não foi possível carregar. Tente de novo.</p>';
  }
}

function _kmaRenderMinhas(aba) {
  if (!_kmaOv || !_kmaMinhas) return;
  const corpo = _kmaOv.querySelector('.p-4:not(.border-b)');
  if (!corpo) return;
  const abas = [['recebidas', 'Recebidas'], ['enviadas', 'Enviadas']];
  if (_kmaMinhas.resp) abas.push(['setor', 'Do meu setor']);
  const lista = (aba === 'setor' ? _kmaMinhas.setor : _kmaMinhas[aba]) || [];
  const media = (aba === 'recebidas' && lista.length) ? (lista.reduce((a, x) => a + x.estrelas, 0) / lista.length) : null;
  const itens = lista.map(a => {
    const quem = aba === 'recebidas' ? a.avaliador_nome
      : aba === 'enviadas' ? a.avaliado_nome
        : `${a.avaliador_nome} avaliou ${a.avaliado_nome}`;
    const tags = (a.tags || []).map(t => `<span class="kma-tag kma-tag-ro">${escHtml(t)}</span>`).join('');
    return `<div class="kma-item"><div class="flex items-center justify-between gap-2"><p class="text-sm font-medium text-slate-900">${escHtml(quem || '')}</p>${_kmaEstrelasTxt(a.estrelas)}</div>
      <p class="text-xs text-slate-500">${_kmaTrechoTxt(a.trecho)} de ${escHtml(formatarDataBR(a.data_viagem))}${aba === 'setor' && a.unidade ? `, ${escHtml(a.setor || '')} (${escHtml(a.unidade)})` : ''}</p>
      ${tags ? `<div class="flex flex-wrap gap-1 mt-1">${tags}</div>` : ''}
      ${a.comentario ? `<p class="text-sm text-slate-700 mt-1">${escHtml(a.comentario)}</p>` : ''}</div>`;
  }).join('') || '<p class="text-sm text-slate-500 py-6 text-center">Nenhuma avaliação.</p>';
  corpo.innerHTML = `<div class="flex gap-2 mb-3" role="tablist">${abas.map(([k, t]) =>
    `<button type="button" role="tab" aria-selected="${k === aba}" class="kma-aba ${k === aba ? 'kma-on' : ''}" data-kma="aba-minhas" data-a="${k}">${t}</button>`).join('')}</div>
    ${media != null ? `<p class="text-sm text-slate-700 mb-2">Média recebida: <b>${media.toFixed(1).replace('.', ',')}</b> em ${lista.length} avaliaç${lista.length === 1 ? 'ão' : 'ões'}</p>` : ''}
    <div style="max-height:55vh;overflow:auto">${itens}</div>`;
}

// ============================================================
// SOLICITANTE: estado dos trechos nos cards e "Minhas solicitações"
// ============================================================
async function kmaCarregarEstadoSolicitante(lista) {
  _kmaEstadoSol = {};
  try {
    const ids = (lista || []).filter(s => s.status === 'Confirmada' && s.data_viagem <= dataLocalISO()).map(s => String(s.id));
    if (!ids.length) return;
    const est = await kmaApi.estado(ids.slice(0, 300));
    (est || []).forEach(k => { _kmaEstadoSol[k.solicitacao_id + '|' + k.trecho] = k; });
  } catch (e) { console.warn('Estado das viagens indisponível:', e); }
}

function kmaHtmlSolicitante(s) {
  if (!s || !usuarioAtual || !mesmoEmail(s.email_solicitante, usuarioAtual.email)) return '';
  const blocos = ['ida', 'volta'].map(t => {
    const k = _kmaEstadoSol[String(s.id) + '|' + t];
    if (!k || !k.concluido_em) return '';
    const km = (k.km_final != null && k.km_inicial != null) ? k.km_final - k.km_inicial : null;
    const nomeCond = (typeof cacheCondutoresParaExibicao !== 'undefined' && condutorPorEmail(cacheCondutoresParaExibicao, k.email_condutor)?.nome) || k.email_condutor;
    let acao;
    if (k.minha_avaliacao) acao = `<span class="kma-txt">Você avaliou ${_kmaEstrelasTxt(k.minha_avaliacao)}</span>`;
    else if (k.prazo_avaliacao && new Date(k.prazo_avaliacao) > new Date()) {
      const i = _kmaRef({ sol: String(s.id), trecho: t, papel: 'solicitante', nome: nomeCond });
      acao = `<button type="button" class="btn-outline text-xs py-2 px-3" data-kma="avaliar" data-r="${i}">Avaliar motorista</button>
        <span class="kma-txt">até ${escHtml(formatarDataBR(String(k.prazo_avaliacao).slice(0, 10)))}</span>`;
    } else acao = '<span class="kma-txt">Sem avaliação</span>';
    return `<div class="kma-bloco kma-ok"><span class="kma-rot">${_kmaTrechoTxt(t)}</span> <span class="kma-txt">Concluída${km != null ? `, ${km} km` : ''}</span>${acao}</div>`;
  }).join('');
  return blocos ? `<div class="kma-solic">${blocos}</div>` : '';
}

// ---------- exportações ----------
window.kmaCarregarEstadoPainel = kmaCarregarEstadoPainel;
window.kmaRenderizarSlotsPainel = kmaRenderizarSlotsPainel;
window.kmaAtualizarResumoDia = kmaAtualizarResumoDia;
window.kmaCarregarAlertas = kmaCarregarAlertas;
window.kmaAbrirMinhasAvaliacoes = kmaAbrirMinhasAvaliacoes;
window.kmaAtualizarBotoesAvaliacoes = kmaAtualizarBotoesAvaliacoes;
window.kmaCarregarEstadoSolicitante = kmaCarregarEstadoSolicitante;
window.kmaHtmlSolicitante = kmaHtmlSolicitante;
window.kmaTrechosDoMotorista = kmaTrechosDoMotorista;
window.kmaPedirCorrecaoDia = (reg, ki, kf, depois) => _kmaAbrirCorrecao({ alvo: 'dia', reg, ki, kf, depois });
