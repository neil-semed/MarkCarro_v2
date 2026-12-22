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


const KMA_ICO = {
  vel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  relogio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  cadeado: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  estrela: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z"/></svg>'
};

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

function _kmaFechar() { if (_kmaOv) { _kmaOv.remove(); _kmaOv = null; } _kmaCtx = null; }

// Folha de baixo (celular) / janela central (computador), no layout dos esboços.
function kmaAbrirFolha(titulo, subtitulo, corpo, rodape, larga) {
  if (_kmaOv) { _kmaOv.remove(); _kmaOv = null; }
  const ov = document.createElement('div');
  ov.className = 'kma-ov';
  ov.innerHTML = `<div class="kma-sheet ${larga ? 'kma-sheet-larga' : ''}" role="dialog" aria-modal="true" aria-label="${escHtml(titulo)}">
    <div class="kma-grab"></div>
    <h3 class="kma-sheet-t">${escHtml(titulo)}</h3>
    ${subtitulo ? `<p class="kma-sheet-s">${escHtml(subtitulo)}</p>` : '<div style="height:12px"></div>'}
    <div class="kma-corpo">${corpo}</div>${rodape || ''}</div>`;
  ov.addEventListener('click', (e) => { if (e.target === ov) _kmaFechar(); });
  document.body.appendChild(ov);
  _kmaOv = ov;
  const foco = ov.querySelector('input,textarea');
  if (foco) setTimeout(() => foco.focus(), 50);
  return ov;
}
window.kmaAbrirFolha = kmaAbrirFolha;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && _kmaOv) _kmaFechar(); });

const _kmaCampoKm = (id, valor, ph) => `<div class="kma-campo">${KMA_ICO.vel}<input id="${id}" type="number" inputmode="numeric" value="${valor != null ? escHtml(String(valor)) : ''}" placeholder="${ph || ''}"></div>`;
const _kmaRodape1 = (rotuloOk, tipoCancel) => `<div class="kma-rodape"><button type="button" class="kma-btn kma-btn-p" data-kma="ok">${rotuloOk}</button><button type="button" class="kma-cancelar" data-kma="fechar">${tipoCancel || 'Cancelar'}</button></div>`;
const _kmaFmtKm = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('pt-BR'));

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

// km inicial sugerido para iniciar uma viagem agora, com a origem do número
function _kmaSugestaoInicial() {
  const concl = _kmaPainel.linhas.filter(k => k.concluido_em && k.km_final != null)
    .sort((a, b) => String(a.concluido_em).localeCompare(String(b.concluido_em)));
  if (concl.length) return { km: concl[concl.length - 1].km_final, de: 'viagem' };
  const d = _kmaPainel.dia;
  if (d) {
    if (d.km_final != null && d.km_final !== '') return { km: d.km_final, de: 'dia' };
    return { km: d.km_inicial, de: 'entrada' };
  }
  return null;
}
const _KMA_DE = { entrada: 'Da entrada de hoje', viagem: 'Km final da viagem anterior', dia: 'Km final do dia, encerrado' };

function kmaRenderizarSlotsPainel() {
  if (!_kmaPainel.ok) return;
  document.querySelectorAll('#lista-painel-dia .kma-slot').forEach(slot => {
    const sol = slot.getAttribute('data-sol');
    const s = (typeof cachePainelDiaHoje !== 'undefined' ? cachePainelDiaHoje : []).find(x => String(x.id) === sol);
    const card = slot.closest('.trip-card');
    if (!s || s.status !== 'Confirmada') { slot.innerHTML = ''; return; }
    const trechos = kmaTrechosDoMotorista(s, usuarioAtual.email);
    slot.innerHTML = trechos.map(t => _kmaHtmlTrechoMotorista(s, t, trechos.length > 1)).join('');
    const todas = trechos.length && trechos.every(t => { const k = _kmaLinhaPainel(s.id, t); return k && k.concluido_em; });
    if (card) card.classList.toggle('kma-card-ok', !!todas);
  });
}

function _kmaHtmlTrechoMotorista(s, trecho, rotular) {
  const k = _kmaLinhaPainel(s.id, trecho);
  const rot = rotular ? `<span class="kma-rot ${trecho === 'volta' ? 'kma-rot-volta' : ''}">${_kmaTrechoTxt(trecho)}</span>` : '';
  const desc = `${s.origem || ''} para ${s.destino || ''}, ${formatarHoraBR(s.hora_saida)}.`;
  const r = (extra) => _kmaRef(Object.assign({ sol: String(s.id), trecho, desc }, extra || {}));
  if (!k) {
    const sug = _kmaSugestaoInicial();
    const box = sug ? `<div class="kma-km-box"><div><div class="kma-km-l">Km inicial</div>
        <div class="kma-km-n">${KMA_ICO.vel}${escHtml(_kmaFmtKm(sug.km))}</div><div class="kma-km-s">${_KMA_DE[sug.de]}</div></div>
        <button type="button" class="kma-link" data-kma="iniciar" data-r="${r()}">Alterar</button></div>` : '';
    return `<div>${rot}${box}<button type="button" class="kma-btn kma-btn-p" style="margin-top:10px" data-kma="iniciar" data-r="${r()}">Iniciar viagem</button></div>`;
  }
  if (!k.concluido_em) {
    return `<div>${rot}<div class="kma-km-box"><div><div class="kma-km-l">Em andamento</div>
        <div class="kma-km-n">${KMA_ICO.vel}${escHtml(_kmaFmtKm(k.km_inicial))}</div><div class="kma-km-s">Km inicial</div></div></div>
      <button type="button" class="kma-btn kma-btn-p" style="margin-top:10px" data-kma="concluir" data-r="${r({ ki: k.km_inicial })}">${KMA_ICO.vel} Concluir viagem</button></div>`;
  }
  const rodou = (k.km_final != null && k.km_inicial != null) ? k.km_final - k.km_inicial : null;
  const dentro = _kmaDiasAtras(k.data_viagem) <= 2;
  let aval;
  if (k.minha_avaliacao) aval = `<span class="kma-txt">Você avaliou ${_kmaEstrelasTxt(k.minha_avaliacao)}</span>`;
  else if (k.prazo_avaliacao && new Date(k.prazo_avaliacao) > new Date()) {
    aval = `<button type="button" class="btn-outline text-xs py-2 px-3" data-kma="avaliar" data-r="${r({ papel: 'motorista', nome: s.nome_ext || nomeSolicitante(s) })}">Avaliar solicitante</button>`;
  } else aval = '<span class="kma-txt">Sem avaliação</span>';
  return `<div>${rot}<div class="kma-concl"><div><div class="kma-concl-t">Odômetro ${escHtml(_kmaFmtKm(k.km_inicial))} → ${escHtml(_kmaFmtKm(k.km_final))}</div>
      <div class="kma-km-s">${KMA_ICO.check.replace('<svg', '<svg style="width:12px;height:12px;display:inline;color:#059669"')} Concluída</div></div>
      <div class="kma-concl-n">${rodou != null ? rodou + ' km' : ''}</div></div>
    <div class="kma-acoes">${aval}${dentro ? `<button type="button" class="kma-link" data-kma="correcao" data-r="${r({ alvo: 'viagem', kmId: k.id, data: k.data_viagem, ki: k.km_inicial, kf: k.km_final })}">Solicitar correção de km</button>` : ''}</div></div>`;
}

// Resumo do dia no topo do painel: banner "Km do dia" e cartão de ação
async function kmaAtualizarResumoDia(hojeISO) {
  const el = document.getElementById('painel-dia-km-status');
  if (!el || !usuarioAtual) return;
  let reg = null;
  try { reg = _kmaPainel.ok ? _kmaPainel.dia : await buscarKM_porData(usuarioAtual.email, hojeISO); }
  catch (e) { el.classList.add('hidden'); return; }
  const linhas = _kmaPainel.linhas;
  const emAndamento = linhas.some(k => !k.concluido_em);
  const concl = linhas.filter(k => k.concluido_em && k.km_final != null);
  const somaViag = concl.reduce((a, k) => a + (k.km_final - k.km_inicial), 0);
  const fechado = reg && reg.km_final != null && reg.km_final !== '';
  const kmDia = fechado ? reg.km_final - reg.km_inicial : somaViag;
  let chip;
  if (!reg) chip = 'Sem km inicial';
  else if (fechado) chip = 'Dia encerrado';
  else if (emAndamento) chip = 'Em viagem';
  else if (linhas.length >= 1) chip = `${concl.length} de ${linhas.length} viagem${linhas.length > 1 ? 's' : ''}`;
  else chip = 'Km inicial ' + _kmaFmtKm(reg.km_inicial);
  const r = (extra) => _kmaRef(Object.assign({ data: hojeISO }, extra || {}));
  let abaixo = '';
  if (!reg) {
    abaixo = `<div class="kma-dash"><div class="kma-dash-t">Km inicial do dia</div>
      <p class="kma-dash-p">Registre o odômetro ao sair. Se surgir uma viagem hoje, esse km é o km inicial dela.</p>
      <button type="button" class="kma-btn kma-btn-p" data-kma="dia-inicio" data-r="${r()}">${KMA_ICO.vel} Registrar km inicial</button></div>`;
  } else if (!fechado && !emAndamento) {
    abaixo = `<div class="kma-dash"><div class="kma-dash-t">Entrada · km inicial ${escHtml(_kmaFmtKm(reg.km_inicial))}</div>
      <p class="kma-dash-p">${linhas.length ? 'Sem viagem em andamento. Informe o km final se o dia terminou.' : 'Sem viagem durante o dia? Informe o km final ao terminar.'}</p>
      <button type="button" class="kma-btn kma-btn-o" data-kma="dia-fim" data-r="${r({ reg })}">Informar km final</button></div>`;
  } else if (fechado) {
    abaixo = `<div class="kma-cartao"><div class="kma-ico kma-ico-cz">${KMA_ICO.cadeado}</div><div style="flex:1">
      <div class="kma-cartao-t">Dia encerrado</div><div class="kma-cartao-p">Km inicial ${escHtml(_kmaFmtKm(reg.km_inicial))}, km final ${escHtml(_kmaFmtKm(reg.km_final))}.</div></div></div>
      <div style="text-align:center;margin-bottom:8px"><button type="button" class="kma-link" data-kma="correcao" data-r="${r({ alvo: 'dia', reg, ki: reg.km_inicial, kf: reg.km_final })}">Solicitar correção de km</button></div>`;
  }
  el.className = '';
  el.innerHTML = `<div class="kma-banner"><div><div class="kma-banner-l">Km do dia</div><div class="kma-banner-n">${escHtml(_kmaFmtKm(kmDia))} km</div></div>
    <span class="kma-banner-chip">${escHtml(chip)}</span></div>${abaixo}`;
}

// ---------- folhas: iniciar / concluir ----------
function _kmaAbrirIniciar(c) {
  const sug = _kmaSugestaoInicial();
  _kmaCtx = { tipo: 'iniciar', sol: c.sol, trecho: c.trecho };
  const dica = sug
    ? (sug.de === 'dia' ? `Km final do dia, encerrado. Iniciar esta viagem reabre o dia.`
      : sug.de === 'viagem' ? 'Km final da viagem anterior. Corrija se o odômetro marcar outro valor.'
        : 'Vem da entrada de hoje. Corrija se o odômetro marcar outro valor.')
    : '';
  kmaAbrirFolha(`Iniciar viagem · ${_kmaTrechoTxt(c.trecho)}`, c.desc || '',
    `<label class="kma-lab" for="kma-ki">Km inicial</label>${_kmaCampoKm('kma-ki', sug ? sug.km : null, 'odômetro agora')}
     ${sug ? `<p class="kma-dica">${escHtml(dica)}</p>` : '<div class="kma-aviso">Você não registrou o km inicial de hoje. Este número passa a ser a entrada do dia.</div>'}`,
    _kmaRodape1('Iniciar viagem'));
}

function _kmaAbrirConcluir(c) {
  _kmaCtx = { tipo: 'concluir', sol: c.sol, trecho: c.trecho, ki: c.ki };
  kmaAbrirFolha(`Concluir viagem · ${_kmaTrechoTxt(c.trecho)}`, c.desc || '',
    `<label class="kma-lab" for="kma-kf">Km final</label>${_kmaCampoKm('kma-kf', null, 'odômetro agora')}
     <div class="kma-par"><span>Km inicial</span><b>${escHtml(_kmaFmtKm(c.ki))}</b></div>
     <div class="kma-par"><span>Percorrido na viagem</span><b id="kma-perc">—</b></div>
     <p class="kma-dica">O trajeto da entrada até o embarque conta nesta viagem.</p>`,
    _kmaRodape1('Concluir viagem'));
}

function _kmaAbrirUltima(ki, kf, trecho) {
  _kmaCtx = { tipo: 'ultima', ki, kf };
  kmaAbrirFolha('Última viagem do dia?', `${_kmaTrechoTxt(trecho)} concluída com km final ${_kmaFmtKm(kf)} (${kf - ki} km).`,
    `<div class="kma-par"><span>Km final desta viagem</span><b>${escHtml(_kmaFmtKm(kf))}</b></div>
     <p class="kma-dica">Se for a última, ${escHtml(_kmaFmtKm(kf))} também será o km final do dia.</p>`,
    `<div class="kma-rodape"><button type="button" class="kma-btn kma-btn-p" data-kma="ultima-sim">Sim, encerrar o dia</button><button type="button" class="kma-btn kma-btn-o" data-kma="ultima-nao">Não, ainda há viagens</button></div>`);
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
  kmaAbrirFolha('Km inicial do dia', 'Registre o odômetro ao sair.',
    `<label class="kma-lab" for="kma-ki">Km inicial</label>${_kmaCampoKm('kma-ki', null, 'odômetro agora')}
     <div class="kma-info">Se uma viagem for atribuída hoje, este km passa a ser o km inicial dela. Sem viagens, você informa o km final no fim do dia.</div>`,
    _kmaRodape1('Salvar km inicial'));
}
function _kmaAbrirDiaFim(c) {
  if (c.aberta) { Components.Toast.error('Conclua a viagem em andamento antes de encerrar o dia.'); return; }
  _kmaCtx = { tipo: 'dia-fim', reg: c.reg };
  kmaAbrirFolha('Km final do dia', `Km inicial ${_kmaFmtKm(c.reg.km_inicial)}.`,
    `<label class="kma-lab" for="kma-kf">Km final</label>${_kmaCampoKm('kma-kf', null, 'odômetro agora')}
     <div class="kma-par"><span>Percorrido hoje</span><b id="kma-perc">—</b></div>
     <div class="kma-aviso">Se uma viagem for atribuída depois, ela parte deste km final.</div>`,
    _kmaRodape1('Salvar km final'));
  _kmaCtx.ki = c.reg.km_inicial;
}

// ---------- folha: pedido de correção ----------
function _kmaAbrirCorrecao(c) {
  const dia = c.alvo === 'dia';
  const data = dia ? c.reg.data || _kmaPainel.data || dataLocalISO() : c.data;
  _kmaCtx = { tipo: 'correcao', alvo: c.alvo, kmId: c.kmId, regId: dia ? c.reg.id : null, data: String(data).slice(0, 10), ki0: c.ki, kf0: c.kf, depois: c.depois };
  kmaAbrirFolha('Solicitar correção de km', `${dia ? 'Km do dia' : 'Viagem'} de ${formatarDataBR(String(data).slice(0, 10))}. Salvo: ${_kmaFmtKm(c.ki)} → ${_kmaFmtKm(c.kf)}.`,
    `<div class="kma-aviso">${KMA_ICO.cadeado.replace('<svg', '<svg style="width:14px;height:14px;display:inline;vertical-align:-2px"')} O km salvo não pode ser editado. Para corrigir, envie um pedido ao admin.</div>
     <div class="grid grid-cols-2 gap-2">
       <div><label class="kma-lab" for="kma-ki">Km inicial</label>${_kmaCampoKm('kma-ki', c.ki)}</div>
       <div><label class="kma-lab" for="kma-kf">Km final correto</label>${_kmaCampoKm('kma-kf', c.kf)}</div>
     </div>
     <label class="kma-lab" for="kma-motivo">Motivo</label>
     <textarea id="kma-motivo" rows="3" maxlength="300" class="kma-area" placeholder="O que foi digitado errado"></textarea>
     <p class="kma-dica">O pedido vai para o admin. Até a decisão, o km salvo continua valendo.</p>`,
    _kmaRodape1('Enviar pedido'));
}

// ---------- folha: avaliação ----------
function _kmaAbrirAvaliar(c) {
  const papel = c.papel === 'motorista' ? 'motorista' : 'solicitante';
  _kmaCtx = { tipo: 'avaliar', sol: c.sol, trecho: c.trecho, papel, estrelas: 0, tags: new Set(), depois: c.depois };
  const alvo = papel === 'solicitante' ? 'motorista' : 'solicitante';
  const estrelas = [1, 2, 3, 4, 5].map(n =>
    `<button type="button" class="kma-estrela-btn" data-kma="estrela" data-n="${n}" aria-label="${n} estrela${n > 1 ? 's' : ''}" aria-pressed="false">★</button>`).join('');
  const tags = KMA_TAGS[papel].map((t, i) =>
    `<button type="button" class="kma-tag" data-kma="tag" data-i="${i}" aria-pressed="false">${escHtml(t)}</button>`).join('');
  kmaAbrirFolha(`Avaliar ${alvo}`, `${c.nome || ''} · ${_kmaTrechoTxt(c.trecho)}`,
    `<div class="kma-estrelas-linha" role="group" aria-label="Nota">${estrelas}</div>
     <div class="flex flex-wrap gap-2" style="margin:12px 0">${tags}</div>
     <label class="kma-lab" for="kma-com">Comentário <span style="font-weight:400;color:#64748b">(opcional)</span></label>
     <textarea id="kma-com" rows="3" maxlength="500" class="kma-area"></textarea>
     <div class="priv-aviso">Descreva a viagem, sem dados pessoais.</div>
     <div class="kma-info">A avaliação mostra seu nome e não pode ser editada nem apagada. Prazo de 3 dias depois da viagem.</div>`,
    _kmaRodape1('Enviar avaliação', 'Avaliar depois'));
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
      _kmaAbrirUltima(c.ki, kf, c.trecho);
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
  else if (vis('tela-dashboard-solicitante') || vis('tela-dashboard-condutor')) kmaAtualizarBotoesAvaliacoes();
}

// "Percorrido" ao vivo enquanto digita o km final
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (!t || t.id !== 'kma-kf' || !_kmaCtx || _kmaCtx.ki == null) return;
  const kf = _kmaNum(t.value), el = document.getElementById('kma-perc');
  if (el) el.textContent = (kf != null && kf >= _kmaCtx.ki) ? `${kf - _kmaCtx.ki} km` : '—';
});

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
    case 'avaliar-primeira': {
      const p = Object.values(_kmaEstadoSol).filter(k => _kmaPodeAvaliarSol(k))[0];
      if (p) _kmaAbrirAvaliar({ sol: String(p.solicitacao_id), trecho: p.trecho, papel: 'solicitante', nome: _kmaNomeCondutor(p.email_condutor) });
      break;
    }
    default: break;
  }
});

// ============================================================
// LANÇAMENTO DENTRO DE 3 DIAS (viagens de dias anteriores)
// ============================================================
function _kmaAbrirRetro(c) {
  _kmaCtx = { tipo: 'retro', sol: c.sol, trecho: c.trecho, ki: c.ki != null ? c.ki : null };
  const campoKi = c.ki != null
    ? `<div class="kma-par"><span>Km inicial</span><b>${escHtml(_kmaFmtKm(c.ki))}</b></div>`
    : `<label class="kma-lab" for="kma-ki">Km inicial</label>${_kmaCampoKm('kma-ki', null, 'odômetro')}`;
  kmaAbrirFolha(`Lançar km · ${_kmaTrechoTxt(c.trecho)}`, `Viagem de ${formatarDataBR(c.data)}. Prazo de 3 dias; depois, só o admin lança.`,
    `${campoKi}<label class="kma-lab" for="kma-kf">Km final</label>${_kmaCampoKm('kma-kf', null, 'odômetro')}`,
    _kmaRodape1('Salvar km'));
}

// ============================================================
// ALERTAS (avaliações a fazer, km a lançar, pedidos de correção)
// ============================================================
function _kmaCartao(icone, classeIco, titulo, texto, hora, acao, urgente) {
  return `<div class="kma-cartao ${urgente ? 'kma-ur' : ''}" style="${acao ? 'flex-wrap:wrap' : ''}"><div class="kma-ico ${classeIco}">${icone}</div>
    <div style="flex:1;min-width:0"><div class="kma-cartao-t">${titulo}</div><div class="kma-cartao-p">${texto}</div>${hora ? `<div class="kma-cartao-h">${hora}</div>` : ''}</div>
    ${acao ? `<div style="flex:1 1 100%">${acao}</div>` : ''}</div>`;
}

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
  lp.forEach(p => {
    const i = _kmaRef({ sol: String(p.solicitacao_id), trecho: p.trecho, papel: p.papel, nome: p.avaliado_nome });
    const quem = p.papel === 'solicitante' ? 'motorista' : 'solicitante';
    const prazo = formatarDataBR(String(p.prazo).slice(0, 10));
    const hoje = p.aviso === 3;
    partes.push(_kmaCartao(KMA_ICO.estrela, 'kma-ico-am',
      hoje ? `Última chance: avalie o ${quem}` : `Avalie o ${quem} da viagem`,
      `${escHtml(p.avaliado_nome || '')} · ${_kmaTrechoTxt(p.trecho)} de ${escHtml(formatarDataBR(p.data_viagem))}. ${hoje ? 'O prazo encerra hoje' : 'Prazo até ' + escHtml(prazo)}.`,
      p.aviso === 2 ? 'Lembrete' : p.aviso === 3 ? 'Último aviso' : 'Nova',
      `<button type="button" class="kma-btn kma-btn-p" data-kma="avaliar" data-r="${i}">Avaliar viagem</button>`, hoje));
  });
  const lk = kmPend.status === 'fulfilled' ? (kmPend.value || []) : [];
  lk.forEach(k => {
    const i = _kmaRef({ sol: String(k.solicitacao_id), trecho: k.trecho, data: k.data_viagem, ki: k.km_inicial != null ? k.km_inicial : null });
    const lim = new Date(String(k.data_viagem).slice(0, 10) + 'T12:00:00'); lim.setDate(lim.getDate() + 3);
    partes.push(_kmaCartao(KMA_ICO.relogio, 'kma-ico-am', `Km de ${escHtml(formatarDataBR(k.data_viagem))} sem registro`,
      `${_kmaTrechoTxt(k.trecho)}: ${escHtml(k.origem || '')} para ${escHtml(k.destino || '')}. Prazo para informar: até ${escHtml(formatarDataBR(dataLocalISO(lim)))}, 23:59.`, '',
      `<button type="button" class="kma-btn kma-btn-p" data-kma="retro" data-r="${i}">${k.km_inicial != null ? 'Informar km final' : 'Informar km'}</button>`, true));
  });
  const limite = Date.now() - 7 * 86400000;
  (corr.status === 'fulfilled' ? (corr.value || []) : []).forEach(c => {
    const dt = formatarDataBR(String(c.data_ref).slice(0, 10));
    const ref = c.tipo === 'dia' ? 'dia' : 'viagem';
    if (c.status === 'pendente') partes.push(_kmaCartao(KMA_ICO.relogio, 'kma-ico-am', `Pedido enviado · ${ref} de ${escHtml(dt)}`,
      `${escHtml(_kmaFmtKm(c.km_final_antes))} → ${escHtml(_kmaFmtKm(c.km_final_novo))}. Aguardando o admin.`, ''));
    else if (c.decidido_em && new Date(c.decidido_em).getTime() > limite) {
      if (c.status === 'aprovada') partes.push(_kmaCartao(KMA_ICO.check, 'kma-ico-ok', `Correção aprovada · ${ref} de ${escHtml(dt)}`,
        `Km final ${escHtml(_kmaFmtKm(c.km_final_antes))} → ${escHtml(_kmaFmtKm(c.km_final_novo))}.`, escHtml(formatarDataHoraBR(c.decidido_em))));
      else partes.push(_kmaCartao(KMA_ICO.cadeado, 'kma-ico-er', `Pedido recusado · ${ref} de ${escHtml(dt)}`,
        `Motivo do admin: ${escHtml(c.motivo_decisao || '')}`, escHtml(formatarDataHoraBR(c.decidido_em))));
    }
  });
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

// resumo do botão "Minhas avaliações" nos dashboards (média recebida e pendentes)
async function kmaAtualizarBotoesAvaliacoes() {
  try {
    const [p, m] = await Promise.all([kmaApi.pendentes(), kmaApi.minhas()]);
    const n = (p || []).length;
    const rec = (m && m.recebidas) || [];
    const media = rec.length ? (rec.reduce((a, x) => a + x.estrelas, 0) / rec.length) : null;
    const txt = [media != null ? `Média recebida ${media.toFixed(1).replace('.', ',')}` : 'Nenhuma nota recebida', n ? `${n} para avaliar` : ''].filter(Boolean).join(' · ');
    document.querySelectorAll('[data-kma-resumo]').forEach(el => { el.textContent = txt; });
  } catch (e) { /* recurso ainda não instalado */ }
}

// ============================================================
// MINHAS AVALIAÇÕES (folha sobre a tela)
// ============================================================
async function kmaAbrirMinhasAvaliacoes() {
  _kmaCtx = null;
  kmaAbrirFolha('Minhas avaliações', '', '<div class="kma-dica" style="text-align:center;padding:24px 0">Carregando...</div>',
    '<div class="kma-rodape"><button type="button" class="kma-cancelar" data-kma="fechar">Fechar</button></div>', true);
  try {
    const [m, resp] = await Promise.all([kmaApi.minhas(), kmaApi.souResp().catch(() => false)]);
    _kmaMinhas = { recebidas: (m && m.recebidas) || [], enviadas: (m && m.enviadas) || [], resp: !!resp, setor: null };
    if (_kmaMinhas.resp) { try { _kmaMinhas.setor = await kmaApi.doSetor(); } catch (e) { _kmaMinhas.setor = []; } }
    _kmaRenderMinhas('recebidas');
  } catch (e) {
    const corpo = _kmaOv && _kmaOv.querySelector('.kma-corpo');
    if (corpo) corpo.innerHTML = '<p class="kma-dica" style="text-align:center;color:#b91c1c">Não foi possível carregar. Tente de novo.</p>';
  }
}

function _kmaRenderMinhas(aba) {
  if (!_kmaOv || !_kmaMinhas) return;
  const corpo = _kmaOv.querySelector('.kma-corpo');
  if (!corpo) return;
  const abas = [['recebidas', `Recebidas · ${_kmaMinhas.recebidas.length}`], ['enviadas', `Enviadas · ${_kmaMinhas.enviadas.length}`]];
  if (_kmaMinhas.resp) abas.push(['setor', 'Do meu setor']);
  const lista = (aba === 'setor' ? _kmaMinhas.setor : _kmaMinhas[aba]) || [];
  const media = (aba === 'recebidas' && lista.length) ? (lista.reduce((a, x) => a + x.estrelas, 0) / lista.length) : null;
  const itens = lista.map(a => {
    const quem = aba === 'recebidas' ? a.avaliador_nome
      : aba === 'enviadas' ? a.avaliado_nome
        : `${a.avaliador_nome} avaliou ${a.avaliado_nome}`;
    const tags = (a.tags || []).join(' · ');
    return `<div class="kma-item"><div class="kma-item-t"><span>${escHtml(quem || '')}</span><span class="kma-item-d">${escHtml(formatarDataBR(a.data_viagem))} · ${_kmaTrechoTxt(a.trecho)}</span></div>
      <div>${_kmaEstrelasTxt(a.estrelas)}${aba === 'setor' && a.unidade ? ` <span class="kma-item-d">${escHtml(a.setor || '')} (${escHtml(a.unidade)})</span>` : ''}</div>
      ${tags ? `<div class="kma-txt" style="margin-top:4px">${escHtml(tags)}</div>` : ''}
      ${a.comentario ? `<p class="kma-txt" style="margin-top:4px;font-style:italic">“${escHtml(a.comentario)}”</p>` : ''}</div>`;
  }).join('') || '<p class="kma-dica" style="text-align:center;padding:20px 0">Nenhuma avaliação.</p>';
  corpo.innerHTML = `<div class="kma-seg" role="tablist">${abas.map(([k, t]) =>
    `<button type="button" role="tab" aria-selected="${k === aba}" class="kma-aba ${k === aba ? 'kma-on' : ''}" data-kma="aba-minhas" data-a="${k}">${escHtml(t)}</button>`).join('')}</div>
    ${media != null ? `<div class="kma-media"><span class="kma-media-n">${media.toFixed(1).replace('.', ',')}</span>${_kmaEstrelasTxt(Math.round(media))}<span class="kma-txt">Notas dadas pelos ${_kmaMinhasPapel()}</span></div>` : ''}
    <div style="max-height:50vh;overflow:auto">${itens}</div>
    <div class="kma-info">Estas notas aparecem para você, para o gestor do setor e para o admin.</div>`;
}
const _kmaMinhasPapel = () => ((usuarioAtual && (usuarioAtual.tipo || '').toLowerCase() === 'condutor') ? 'solicitantes' : 'motoristas');

// ============================================================
// SOLICITANTE: estado dos trechos nos cards e "Minhas solicitações"
// ============================================================
const _kmaNomeCondutor = (email) => (typeof cacheCondutoresParaExibicao !== 'undefined' && condutorPorEmail(cacheCondutoresParaExibicao, email)?.nome) || email || '';
const _kmaPodeAvaliarSol = (k) => k && k.concluido_em && !k.minha_avaliacao && k.prazo_avaliacao && new Date(k.prazo_avaliacao) > new Date();

async function kmaCarregarEstadoSolicitante(lista) {
  _kmaEstadoSol = {};
  try {
    const ids = (lista || []).filter(s => s.status === 'Confirmada' && s.data_viagem <= dataLocalISO()).map(s => String(s.id));
    if (ids.length) {
      const est = await kmaApi.estado(ids.slice(0, 300));
      (est || []).forEach(k => { _kmaEstadoSol[k.solicitacao_id + '|' + k.trecho] = k; });
    }
  } catch (e) { console.warn('Estado das viagens indisponível:', e); }
  const f = document.getElementById('kma-faixa-solic');
  if (f) {
    const n = Object.values(_kmaEstadoSol).filter(_kmaPodeAvaliarSol).length;
    f.innerHTML = n ? `<span style="display:flex;align-items:center;gap:8px"><span style="color:#f59e0b;font-size:20px" aria-hidden="true">★</span>${n} viagem${n > 1 ? 'ns' : ''} para avaliar</span>
      <button type="button" class="btn-primary text-sm py-2 px-4" data-kma="avaliar-primeira">Avaliar</button>` : '';
  }
}

function kmaHtmlSolicitante(s) {
  if (!s || !usuarioAtual || !mesmoEmail(s.email_solicitante, usuarioAtual.email)) return '';
  const blocos = ['ida', 'volta'].map(t => {
    const k = _kmaEstadoSol[String(s.id) + '|' + t];
    if (!k || !k.concluido_em) return '';
    const km = (k.km_final != null && k.km_inicial != null) ? k.km_final - k.km_inicial : null;
    const nomeCond = _kmaNomeCondutor(k.email_condutor);
    const ini = String(nomeCond).split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
    let acao;
    if (k.minha_avaliacao) acao = `<span class="kma-txt">Você avaliou ${_kmaEstrelasTxt(k.minha_avaliacao)}</span>`;
    else if (_kmaPodeAvaliarSol(k)) {
      const dias = Math.max(0, Math.ceil((new Date(k.prazo_avaliacao) - new Date()) / 86400000));
      const i = _kmaRef({ sol: String(s.id), trecho: t, papel: 'solicitante', nome: nomeCond });
      acao = `<span class="kma-chip-prazo">${dias <= 1 ? 'Encerra hoje' : 'Encerra em ' + dias + ' dias'}</span>
        <button type="button" class="btn-primary text-xs py-2 px-3" data-kma="avaliar" data-r="${i}">Avaliar viagem</button>`;
    } else acao = '<span class="kma-txt">Sem avaliação</span>';
    return `<div class="kma-solic-l"><span style="display:flex;align-items:center;gap:8px"><span class="kma-avatar">${escHtml(ini)}</span>
      <span class="kma-txt">${_kmaTrechoTxt(t)} · ${escHtml(nomeCond)}${km != null ? ` · ${km} km` : ''}</span></span><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${acao}</span></div>`;
  }).join('');
  return blocos ? `<div class="kma-solic">${blocos}</div>` : '';
}

// ============================================================
// REGISTRO DE KM: total e linha do dia (esboço v5, telas 8 e 9)
// ============================================================
async function kmaHtmlLinhaDoDia(dataISO, reg) {
  let viagens = [];
  try { viagens = (await kmaApi.doDia(dataISO)) || []; } catch (e) { return ''; }
  const fechado = reg && reg.km_final != null && reg.km_final !== '';
  if (!viagens.length && !reg) return '';
  let sols = [];
  if (viagens.length) { try { sols = (await buscarSolicitacoesPorData(dataISO, dataISO)) || []; } catch (e) { sols = []; } }
  const soma = viagens.filter(k => k.km_final != null).reduce((a, k) => a + (k.km_final - k.km_inicial), 0);
  const total = fechado ? reg.km_final - reg.km_inicial : soma;
  const pontos = [];
  if (reg) pontos.push(`<div class="kma-ponto"><div class="kma-ponto-t"><span>Entrada</span></div><div class="kma-txt">Km inicial ${escHtml(_kmaFmtKm(reg.km_inicial))}</div></div>`);
  viagens.forEach(k => {
    const s = sols.find(x => String(x.id) === String(k.solicitacao_id)) || {};
    const km = k.km_final != null ? k.km_final - k.km_inicial : null;
    pontos.push(`<div class="kma-ponto"><div class="kma-ponto-t"><span><span class="kma-rot ${k.trecho === 'volta' ? 'kma-rot-volta' : ''}">${_kmaTrechoTxt(k.trecho)}</span> <span class="kma-txt">${escHtml(formatarHoraBR(s.hora_saida) || '')}</span></span>
      <span style="color:#044AAA">${km != null ? km + ' km' : 'Em andamento'}</span></div>
      <div class="kma-txt">${escHtml(s.origem || '')} → ${escHtml(s.destino || '')} · ${escHtml(_kmaFmtKm(k.km_inicial))} → ${k.km_final != null ? escHtml(_kmaFmtKm(k.km_final)) : '...'}</div></div>`);
  });
  if (fechado) pontos.push(`<div class="kma-ponto kma-ponto-fim"><div class="kma-ponto-t"><span>Encerramento</span><span style="color:#044AAA">${total} km</span></div><div class="kma-txt">Km final ${escHtml(_kmaFmtKm(reg.km_final))}</div></div>`);
  return `<div class="kma-total"><div><div class="kma-banner-l">Total percorrido${reg ? ` · ${escHtml(_kmaFmtKm(reg.km_inicial))}${fechado ? ' → ' + escHtml(_kmaFmtKm(reg.km_final)) : ''}` : ''}</div>
      <div class="kma-banner-n">${escHtml(_kmaFmtKm(total))} km</div></div><span class="kma-banner-chip">${viagens.length ? viagens.length + (viagens.length > 1 ? ' viagens' : ' viagem') : 'Sem viagens'}</span></div>
    <div class="kma-lab">Linha do dia</div><div class="kma-linha-dia">${pontos.join('')}</div>`;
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
window.kmaHtmlLinhaDoDia = kmaHtmlLinhaDoDia;
window.kmaTrechosDoMotorista = kmaTrechosDoMotorista;
window.kmaPedirCorrecaoDia = (reg, ki, kf, depois) => _kmaAbrirCorrecao({ alvo: 'dia', reg, ki, kf, depois });
