// ============================================================
// MARKCARRO - Utilitários
// ============================================================

// ============================================================
// SEGURANÇA - escape central de HTML (anti-XSS)
// ------------------------------------------------------------
// Todo texto que vem do banco (nome, origem, destino, justificativa,
// setor, unidade, e-mail...) e é colocado dentro de HTML montado em
// string (innerHTML / template literal) DEVE passar por escHtml().
// Sem isso, quem digitar <img src=x onerror=...> num campo executa
// script no navegador de quem abrir a tela (inclusive do Admin).
// Seguro em texto, em atributos entre aspas ("..." ou '...') - NÃO é
// seguro dentro de onclick="..." / href="javascript:" (não use dado
// livre nesses lugares; passe só o id numérico).
// ============================================================
function escHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"'`]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
}
window.escHtml = escHtml;

// SEGURANÇA - política de senha (mesma regra no cadastro, na troca de senha e
// na criação de usuário pelo Admin). Devolve o texto do erro, ou '' se estiver ok.
const _SENHAS_FRACAS = ['12345678','123456789','1234567890','senha123','senha1234','trocar-123','trocar123','mudar123','mudar-123',
  'password','password1','qwerty123','abc12345','11111111','00000000','semed123','markcarro','markcarro1','novalima1','novalima123'];
function validarForcaSenha(senha, email) {
  const s = String(senha == null ? '' : senha);
  if (s.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (s.length > 72) return 'A senha pode ter no máximo 72 caracteres.';
  if (!/[A-Za-z]/.test(s) || !/[0-9]/.test(s)) return 'A senha deve misturar letras e números.';
  if (_SENHAS_FRACAS.includes(s.toLowerCase())) return 'Essa senha é muito comum. Escolha outra.';
  const usuario = String(email || '').split('@')[0].toLowerCase();
  if (usuario.length >= 4 && s.toLowerCase().includes(usuario)) return 'A senha não pode conter o seu e-mail.';
  return '';
}
window.validarForcaSenha = validarForcaSenha;

function formatarDataBR(valor) {
  if (!valor) return "";
  if (valor instanceof Date) {
    return valor.toLocaleDateString('pt-BR');
  }
  const partes = valor.split("-");
  if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
  return valor;
}

function formatarHoraBR(valor) {
  if (!valor) return "";
  if (valor instanceof Date) {
    return valor.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return valor.substring(0, 5);
}

function formatarDataHoraBR(valor) {
  if (!valor) return "";
  if (valor instanceof Date) {
    return valor.toLocaleString('pt-BR');
  }
  // CORREÇÃO: timestamps do Supabase vêm em ISO 8601 com "T" no meio
  // (ex: "2026-09-14T13:45:00+00:00"), não com espaço - o split(" ")
  // antigo não achava separador nenhum, jogava a string inteira (com
  // "T" e fuso) pro formatarDataBR, e a hora saía sempre em branco.
  // new Date() entende ISO 8601 nativamente, então tentamos isso primeiro.
  const data = new Date(valor);
  if (!isNaN(data.getTime())) {
    return `${formatarDataBR(data)} ${formatarHoraBR(data)}`;
  }
  // Fallback pro formato antigo "YYYY-MM-DD HH:MM:SS" (com espaço),
  // caso algum dado venha nesse formato em vez de ISO.
  return `${formatarDataBR(valor.split(" ")[0])} ${formatarHoraBR(valor.split(" ")[1])}`;
}

// Data de HOJE no horário de Brasília (YYYY-MM-DD), independente do fuso do aparelho.
// O dia vira exatamente às 00:00 de Brasília. new Date().toISOString() usa UTC e
// já devolvia o dia SEGUINTE depois das 21h.
function dataLocalISO(d) {
  d = d || new Date();
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
    const g = t => p.find(x => x.type === t).value;
    return `${g('year')}-${g('month')}-${g('day')}`;
  } catch (e) {
    const b = new Date(d.getTime() - 3 * 3600000);
    return b.toISOString().slice(0, 10);
  }
}

// YYYY-MM-DD de um Date "de calendário" (criado com new Date(a, m, d, 12) ou a partir de 'AAAA-MM-DDT12:00:00'),
// lendo os componentes locais - sem conversão de fuso.
function isoDeDataCalendario(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// "Ida" / "Volta" em negrito e sublinhado (HTML) - usado nas etiquetas e linhas de motorista.
const IDA_DESTAQUE = '<b><u>Ida</u></b>';
const VOLTA_DESTAQUE = '<b><u>Volta</u></b>';
function papelIdaVoltaHtml(papel) {
  // Tudo dentro de UM <span inline-block>: a etiqueta (.trip-tag) é inline-flex e, lá, o espaço
  // entre itens soltos some (virava "IDAEVOLTA"). Os espaços ao redor do "e" são &nbsp; fixos.
  const E = '&nbsp;<span style="text-transform:none;font-weight:700;text-decoration:none">e</span>&nbsp;';
  if (papel === 'Ida e Volta') return `<span style="display:inline-block;white-space:nowrap">${IDA_DESTAQUE}${E}${VOLTA_DESTAQUE}</span>`;
  if (papel === 'Ida') return IDA_DESTAQUE;
  if (papel === 'Volta') return VOLTA_DESTAQUE;
  return papel;
}

// Dia de Brasília deslocado N dias (0 = hoje, 1 = amanhã...). Sem horário de verão no Brasil: -03:00 fixo.
function diaBrasilia(offsetDias) {
  return dataLocalISO(new Date(Date.now() + (offsetDias || 0) * 86400000));
}

// Acha o condutor pelo e-mail sem diferenciar maiúscula/minúscula nem espaços.
function condutorPorEmail(lista, email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return undefined;
  return (lista || []).find(x => String(x.email || '').trim().toLowerCase() === e);
}

// Nome do solicitante: nome digitado pelo gestor (externo) -> nome do cadastro do usuário
// (achado pelo e-mail em cacheNomesUsuarios, preenchida por carregarNomesUsuarios()) -> e-mail.
let cacheNomesUsuarios = {};
let cacheTelefonesUsuarios = {};
// Telefone do solicitante: o digitado pelo gestor (telefone_ext) ou o do cadastro dele
// (cacheTelefonesUsuarios, preenchida por carregarNomesUsuarios()).
function telefoneSolicitante(s) {
  if (!s) return '';
  if (s.telefone_ext) return s.telefone_ext;
  return cacheTelefonesUsuarios[String(s.email_solicitante || '').trim().toLowerCase()] || '';
}
function nomeSolicitante(s) {
  if (!s) return '';
  if (s.nome_ext) return s.nome_ext;
  const e = String(s.email_solicitante || '').trim();
  return cacheNomesUsuarios[e.toLowerCase()] || e;
}

function dataBRparaISO(dataBR) {
  if (!dataBR) return "";
  const partes = dataBR.split("/");
  if (partes.length === 3) return `${partes[2]}-${partes[1]}-${partes[0]}`;
  return dataBR;
}

function dataISOparaBR(dataISO) {
  return formatarDataBR(dataISO);
}

function aplicarMascaraTelefone(input) {
  let v = input.value.replace(/\D/g, "");
  if (v.length > 11) v = v.substring(0, 11);
  if (v.length > 10) v = v.replace(/^(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
  else if (v.length > 6) v = v.replace(/^(\d{2})(\d{4})(\d{0,4})$/, "($1) $2-$3");
  else if (v.length > 2) v = v.replace(/^(\d{2})(\d{0,5})$/, "($1) $2");
  input.value = v;
}

function classeStatus(status) {
  if (status === 'Confirmada') return 'badge-confirmada';
  if (status === 'Cancelada') return 'badge-cancelada';
  if (status === 'Em Análise') return 'badge-em-analise';
  if (status === 'Ocupado') return 'badge-ocupado';
  if (status === 'Desprezado') return 'badge-desprezado';
  return 'badge-pendente';
}

// Cor da faixa lateral do ".trip-card" (Minha Agenda do Condutor, Minhas
// Solicitações do Solicitante) - mesma lógica de classeStatus(), só que
// devolvendo a classe de borda em vez da de badge (ver index.html).
function classeCorBordaViagem(status) {
  if (status === 'Confirmada') return 'trip-card-confirmada';
  if (status === 'Cancelada') return 'trip-card-cancelada';
  if (status === 'Em Análise') return 'trip-card-em-analise';
  if (status === 'Ocupado') return 'trip-card-ocupado';
  if (status === 'Desprezado') return 'trip-card-desprezado';
  return 'trip-card-pendente';
}

// Ícones pequenos (SVG embutido, sem depender de nenhuma biblioteca externa
// tipo Font Awesome) usados dentro dos ".trip-card" - mesmo estilo (outline,
// stroke=currentColor) dos ícones que Components.Toast já usa.
const IconesViagem = {
  usuario: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>',
  carro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l1.5-4.5A2 2 0 018.4 7h7.2a2 2 0 011.9 1.5L19 13m-14 0v5a1 1 0 001 1h1a1 1 0 001-1v-1h8v1a1 1 0 001 1h1a1 1 0 001-1v-5m-14 0h14"/><circle cx="7.5" cy="16" r="1"/><circle cx="16.5" cy="16" r="1"/></svg>',
  passageiros: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-1a4 4 0 00-3-3.87M9 20H4v-1a4 4 0 013-3.87m5-4a4 4 0 100-8 4 4 0 000 8zm7 4a3 3 0 100-6 3 3 0 000 6zM5 12a3 3 0 100-6 3 3 0 000 6z"/></svg>',
  calendario: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>'
};

// PEDIDO DO USUÁRIO ("aba Próximas não carrega nada"): contas antigas
// podem ter o e-mail salvo em profiles/solicitacoes com letras maiúsculas
// diferentes de como o Supabase Auth guarda internamente (ele sempre
// normaliza pra minúsculas) - uma comparação exata (===) entre
// condutor_ida/condutor_volta e usuarioAtual.email então falha só por
// causa da caixa das letras, mesmo sendo "o mesmo" e-mail, e a corrida
// some da tela sem erro nenhum. Usado em toda comparação de e-mail de
// condutor (Painel do Dia, Agenda Geral, Dashboard, Próximas Agendas).
function mesmoEmail(a, b) {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Mesma ideia do mesmoEmail() acima, só que pra placa: MarkCarro e Bora Lá
// são 2 cadastros de texto livre, digitados por pessoas diferentes em
// sistemas diferentes ("ABC-1234" vs "ABC1234" vs "abc 1234" etc.) -
// comparar só com toUpperCase pode nunca bater mesmo sendo a mesma van, e
// a viagem do Bora Lá simplesmente não aparece pro condutor - sem erro
// nenhum. Usado em toda comparação de placa entre os 2 sistemas (Painel
// do Dia, Próximas Agendas).
function mesmaPlaca(a, b) {
  const norm = (p) => (p || '').toString().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const na = norm(a), nb = norm(b);
  return !!na && !!nb && na === nb;
}

function obterIniciais(nome) {
  if (!nome) return '?';
  const partes = nome.trim().split(/\s+/);
  if (partes.length === 1) return partes[0].substring(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

function debounce(fn, delay) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

function mostrarToast(mensagem, tipo = 'info') {
  if (window.Components?.Toast) {
    window.Components.Toast.show(mensagem, tipo);
  } else {
    alert(mensagem);
  }
}

// Aviso de CNH vencida/a vencer (equivalente ao buscarAvisosCnh do sistema
// antigo em Apps Script): mostra um alerta amarelo listando condutores cuja
// CNH já venceu ou vence em até 30 dias. Usado em Gerenciar Condutores e no
// topo do Painel do Gestor.
function renderizarAvisoCnh(containerId, condutores) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const avisos = [];
  (condutores || []).forEach(c => {
    if (!c.validade_cnh) return;
    const validade = new Date(c.validade_cnh + 'T00:00:00');
    if (isNaN(validade.getTime())) return;
    const diffDias = Math.round((validade - hoje) / 86400000);
    if (diffDias < 0) {
      avisos.push(`<strong>${escHtml(c.nome)}</strong>: CNH vencida há ${Math.abs(diffDias)} dia(s)`);
    } else if (diffDias <= 30) {
      avisos.push(`<strong>${escHtml(c.nome)}</strong>: CNH vence em ${diffDias} dia(s)`);
    }
  });

  if (!avisos.length) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = `
    <div class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
      <p class="font-semibold mb-1 flex items-center gap-1.5">
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        Atenção: CNH de condutores vencendo
      </p>
      <ul class="list-disc list-inside space-y-0.5">${avisos.map(a => `<li>${a}</li>`).join('')}</ul>
    </div>
  `;
}

// Som curto de notificação (equivalente ao tocarSomNotificacao do sistema de
// referência): usa a Web Audio API diretamente, sem nenhum arquivo de áudio.
//
// CORREÇÃO (pedido do usuário: "colocar som acionável toda notificação
// recebida" - o disparo já existia em atualizarContadorNotificacoes(),
// login.js, mas NUNCA se ouvia nada): todo navegador bloqueia áudio até a
// pessoa interagir com a página pelo menos uma vez (política de autoplay) -
// como o contador de notificações roda sozinho a cada 60s em segundo
// plano, criar um AudioContext NOVO a cada chamada (como era antes) sempre
// nascia "suspended" nesse meio tempo, e osc.start() numa contexto
// suspenso não toca nada nem lança erro nenhum (falha 100% silenciosa,
// sem console.error pra avisar). Agora usa UM ÚNICO AudioContext
// compartilhado, "destravado" (resume()) no primeiro clique/toque da
// pessoa em qualquer lugar da página (ver _destravarSomNotificacao logo
// abaixo) - depois disso ele fica liberado pelo resto da sessão, mesmo
// pra sons disparados sozinhos pelo polling.
let _ctxSomNotificacao = null;

function _obterCtxSomNotificacao() {
  if (_ctxSomNotificacao) return _ctxSomNotificacao;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    _ctxSomNotificacao = new Ctx();
  } catch (e) {
    return null;
  }
  return _ctxSomNotificacao;
}

function _destravarSomNotificacao() {
  const ctx = _obterCtxSomNotificacao();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

// Primeiro clique/toque em QUALQUER lugar da página (login, qualquer tela)
// já destrava o áudio pro resto da sessão - roda uma vez só.
document.addEventListener('click', _destravarSomNotificacao, { once: true });
document.addEventListener('touchstart', _destravarSomNotificacao, { once: true, passive: true });

function tocarSomNotificacao() {
  try {
    const ctx = _obterCtxSomNotificacao();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const osc = ctx.createOscillator();
    const ganho = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    ganho.gain.setValueAtTime(0.15, ctx.currentTime);
    ganho.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.connect(ganho).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch (e) {
    // Sem suporte a Web Audio - segue sem som, não é crítico.
  }
}

window.formatarDataBR = formatarDataBR;
window.formatarHoraBR = formatarHoraBR;
window.formatarDataHoraBR = formatarDataHoraBR;
window.dataBRparaISO = dataBRparaISO;
window.dataISOparaBR = dataISOparaBR;
window.aplicarMascaraTelefone = aplicarMascaraTelefone;
window.classeStatus = classeStatus;
window.classeCorBordaViagem = classeCorBordaViagem;
window.IconesViagem = IconesViagem;
window.mesmoEmail = mesmoEmail;
window.mesmaPlaca = mesmaPlaca;
window.obterIniciais = obterIniciais;
window.debounce = debounce;
window.mostrarToast = mostrarToast;
window.renderizarAvisoCnh = renderizarAvisoCnh;
window.tocarSomNotificacao = tocarSomNotificacao;


// ============================================================
// "Ver mapa" (etapa 3) - abre o Google Maps numa busca; só link externo,
// sem GPS e sem custo. O texto vem do banco (origem_mapa/destino_mapa):
// endereço do local da lista, ou o texto digitado em "Outro local".
// Sem texto = sem botão.
// ============================================================
function urlMapa(texto) {
  const t = String(texto == null ? '' : texto).trim();
  if (!t) return '';
  const consulta = /nova lima/i.test(t) ? t : `${t}, Nova Lima, MG`;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(consulta);
}

function htmlVerMapa(texto) {
  const url = urlMapa(texto);
  if (!url) return '';
  return `<a class="btn-ver-mapa" href="${url}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" aria-label="Ver no mapa">` +
    '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg> Ver mapa</a>';
}

// Endereço do local abaixo do nome, nos cards de viagem. Usa o texto gravado na própria
// viagem (origem_mapa/destino_mapa). Some quando não há endereço ou quando o texto é igual
// ao nome (Outro local digitado), para não repetir a mesma linha.
function htmlEnderecoPonto(nome, mapa) {
  const e = String(mapa == null ? '' : mapa).trim();
  if (!e) return '';
  const chave = (t) => String(t == null ? '' : t).trim().replace(/\s+/g, ' ').toLowerCase();
  if (chave(e) === chave(nome)) return '';
  return `<span class="trip-route-end">${escHtml(e)}</span>`;
}
