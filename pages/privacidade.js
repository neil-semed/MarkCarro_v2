// ============================================================
// MARKCARRO - Privacidade e LGPD (lado do usuário)
// ============================================================
// Política de privacidade (aberta sem login), ciência da política, "Meus dados"
// (ver, baixar, pedir correção, encerrar conta) e meus pedidos.
// Dados do controlador e do encarregado vêm do banco (privacidade_info, SQL 18).
// Todo texto vindo do banco passa por escHtml; botões usam data-priv.
// ============================================================

let _privOv = null;
let _privInfo = null;
let _privChecado = '';
let _privMeus = null;

const _privMsg = (e) => (e && (e.message || e.error_description)) || 'Não foi possível concluir. Tente de novo.';

async function privInfo(forcar) {
  if (_privInfo && !forcar) return _privInfo;
  _privInfo = (await _rpcEtapa3('privacidade_info')) || {};
  return _privInfo;
}

function _privFechar() { if (_privOv) { _privOv.remove(); _privOv = null; } }

// Folha de baixo (APK) / janela central (navegador). fixo = não fecha por clique fora nem por Esc.
function _privFolha(titulo, subtitulo, corpo, rodape, opcoes) {
  const o = opcoes || {};
  _privFechar();
  const ov = document.createElement('div');
  ov.className = 'kma-ov';
  ov.style.zIndex = '1100';
  ov.innerHTML = `<div class="kma-sheet kma-sheet-larga" role="dialog" aria-modal="true" aria-label="${escHtml(titulo)}">
    <div class="kma-grab"></div>
    <h3 class="kma-sheet-t">${o.voltar ? '<button type="button" data-priv="fechar" aria-label="Voltar" style="margin-right:6px;border:0;background:none;font-size:22px;color:#044AAA;cursor:pointer">‹</button>' : ''}${escHtml(titulo)}</h3>
    ${subtitulo ? `<p class="kma-sheet-s">${escHtml(subtitulo)}</p>` : '<div style="height:12px"></div>'}
    <div class="kma-corpo">${corpo}</div>${rodape || ''}</div>`;
  if (!o.fixo) ov.addEventListener('click', (e) => { if (e.target === ov) _privFechar(); });
  ov._fixo = !!o.fixo;
  document.body.appendChild(ov);
  _privOv = ov;
  return ov;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && _privOv && !_privOv._fixo) _privFechar(); });

// ---------------------------------------------------------------- política
function _privPrazo(info, chave, unid, padrao) {
  const n = Number(info[chave]) || padrao;
  return `${n} ${unid === 'dias' ? 'dias' : (n === 1 ? 'ano' : 'anos')}`;
}

function privSecoes(info) {
  const e = (v) => escHtml(String(v == null ? '' : v));
  const ctl = e(info.controlador || 'Secretaria responsável pelo seu cadastro');
  const nomeEnc = String(info.encarregado_nome || '').trim();
  const contatos = [info.encarregado_email, info.encarregado_telefone].map(x => String(x || '').trim()).filter(Boolean).map(e).join(' · ');
  const enc = nomeEnc
    ? `<p>Encarregado pelo tratamento de dados: ${e(nomeEnc)}${contatos ? ' · ' + contatos : ''}.</p>`
    : '<p>O encarregado ainda não foi informado neste sistema. Enquanto isso, fale com o administrador da sua secretaria.</p>';
  return [
    ['Quem trata os dados', `<p>Controlador: ${ctl}.</p>${enc}<p>Vale para o MarkCarro no navegador e no aplicativo Android.</p>`],
    ['Quais dados', `<ul>
      <li>Conta: nome, e-mail, telefone, unidade, setor, secretaria e perfil de acesso. A senha fica protegida no serviço de login e ninguém consegue lê-la.</li>
      <li>Motoristas: também CNH, validade da CNH, placa e modelo do veículo.</li>
      <li>Solicitações: data, horário, origem, destino, endereço informado em "Outro local", quantidade de passageiros e justificativa. Quando o administrador registra a viagem para outra pessoa, nome, telefone e e-mail dessa pessoa.</li>
      <li>Uso do veículo: km inicial e final por viagem e por dia, e pedidos de correção de km.</li>
      <li>Avaliações: nota, marcadores e comentário, com o nome de quem avaliou e de quem foi avaliado.</li>
      <li>Avisos dentro do sistema e o registro de quem decidiu cada pedido.</li>
      <li>Acesso: endereço IP e navegador, recebidos pelos serviços que hospedam o sistema.</li></ul>
      <p>Não coletamos CPF, RG, foto nem a localização do aparelho. Os passageiros entram só como quantidade, sem nome.</p>`],
    ['Para que usamos', `<p>Organizar e acompanhar as viagens oficiais da secretaria, identificar quem pede e quem conduz, controlar o uso da frota e o km rodado, acompanhar a qualidade do serviço pelas avaliações, avisar sobre viagens, pedidos e prazos, e prestar contas.</p>
      <p>A base legal é a execução de políticas públicas e o cumprimento das atribuições do poder público (LGPD, art. 7º, III, e art. 23). Não usamos os dados para publicidade e não os vendemos.</p>`],
    ['Com quem compartilhamos', `<ul>
      <li>Administradores e gestores da sua secretaria, conforme o perfil de acesso.</li>
      <li>Motoristas veem quem pediu a viagem, o setor e o telefone, para executar o serviço.</li>
      <li>Bora Lá, sistema de excursões da secretaria: recebe placa, motorista, horário, origem, destino, quantidade de pessoas, unidade, setor e telefone do setor, além do km do dia do motorista.</li>
      <li>Supabase: banco de dados e login, com servidores em São Paulo.</li>
      <li>Brevo: envio dos e-mails de aviso. Recebe o nome e o e-mail do destinatário.</li>
      <li>GitHub: hospedagem do aplicativo e do arquivo de instalação do Android.</li></ul>
      <p>O Brevo e o GitHub podem tratar dados fora do Brasil (LGPD, art. 33).</p>`],
    ['Por quanto tempo guardamos', `<ul>
      <li>Solicitações, viagens e km: ${_privPrazo(info, 'guarda_solicitacoes_anos', 'anos', 5)}. Depois disso, nome, contato e justificativa são removidos e ficam só data, trajeto, setor e km.</li>
      <li>Avaliações: ${_privPrazo(info, 'guarda_avaliacoes_anos', 'anos', 2)}, depois sem identificação e sem comentário.</li>
      <li>Avisos dentro do sistema: ${_privPrazo(info, 'guarda_notificacoes_dias', 'dias', 90)}.</li>
      <li>Conta encerrada: telefone e CNH saem na hora, e o nome sai depois de ${_privPrazo(info, 'guarda_contas_anos', 'anos', 2)}.</li></ul>
      <p>Viagens já realizadas não são apagadas antes do prazo, porque servem à prestação de contas (LGPD, art. 16, I). Os prazos seguem a tabela de temporalidade do município e podem mudar.</p>`],
    ['Seus direitos', `<p>Você pode confirmar que tratamos seus dados, ver quais são, corrigir, pedir anonimização ou eliminação do que for desnecessário, receber uma cópia, saber com quem compartilhamos e pedir informação sobre o tratamento (LGPD, art. 18).</p>
      <p>Para pedir, abra o menu do usuário e toque em "Meus dados e privacidade". A resposta vem em até 15 dias. Você também pode falar direto com o encarregado.</p>
      <p>Se a resposta não resolver, você pode reclamar à Autoridade Nacional de Proteção de Dados (gov.br/anpd).</p>`],
    ['O que pedimos de você', `<p>Nos campos de texto livre, escreva só o necessário. Não inclua dados de saúde nem dados de outras pessoas. Use endereço residencial só quando a viagem exigir. Guarde sua senha e troque-a se suspeitar de uso por outra pessoa.</p>`],
    ['Segurança', `<p>O acesso exige login. Cada perfil vê só o que precisa, dentro da sua secretaria. A comunicação usa conexão protegida (HTTPS). Se houver um incidente que ofereça risco aos titulares, a secretaria comunica as pessoas afetadas e a ANPD (LGPD, art. 48).</p>`],
    ['Versão', `<p>Versão ${e(info.versao_politica || '1')} da política. Quando ela mudar, o sistema pede uma nova confirmação de leitura.</p>`]
  ];
}

function _privHtmlPolitica(info) {
  return privSecoes(info).map(([t, h], i) => `<details class="priv-sec" ${i === 0 ? 'open' : ''}><summary>${escHtml(t)}</summary><div class="priv-txt">${h}</div></details>`).join('');
}

async function privAbrirPolitica() {
  let info;
  try { info = await privInfo(true); } catch (e) { info = {}; }
  _privFolha('Privacidade e dados pessoais', '', _privHtmlPolitica(info),
    '<div class="kma-rodape"><button type="button" class="kma-btn kma-btn-p" data-priv="fechar">Fechar</button></div>', { voltar: true });
}

// ---------------------------------------------------------------- ciência
async function privVerificarCiencia() {
  try {
    if (typeof usuarioAtual === 'undefined' || !usuarioAtual || !usuarioAtual.email) return;
    if (_privChecado === usuarioAtual.email) return;
    _privChecado = usuarioAtual.email;
    const [info, md] = await Promise.all([privInfo(true), _rpcEtapa3('meus_dados')]);
    const versao = Number(info.versao_politica) || 1;
    const atual = md && md.perfil ? Number(md.perfil.privacidade_versao) || 0 : versao;   // sem retorno (ex.: treinamento): não pergunta
    if (!md || !md.perfil || atual >= versao) return;
    // quem marcou a caixa no cadastro já leu esta versão: só registra
    try {
      const { data } = await _sb.auth.getSession();
      const meta = data && data.session && data.session.user && data.session.user.user_metadata;
      if (meta && Number(meta.privacidade_versao) === versao) { await _rpcEtapa3('registrar_ciencia_privacidade', { p_versao: versao }); return; }
    } catch (e) { /* segue para o aviso */ }
    _privAbrirCiencia(info, versao, atual > 0);
  } catch (e) { console.error('Ciência da política:', e); }
}

function _privAbrirCiencia(info, versao, mudou) {
  _privFolha(mudou ? 'Política de privacidade atualizada' : 'Política de privacidade',
    mudou ? 'A política mudou desde a sua última leitura.' : 'Leia como o MarkCarro usa os seus dados.',
    _privHtmlPolitica(info),
    `<div class="kma-rodape"><button type="button" class="kma-btn kma-btn-p" data-priv="ciente" data-v="${versao}">Li e estou ciente</button></div>`,
    { fixo: true });
}

async function _privRegistrarCiencia(versao) {
  try {
    await _rpcEtapa3('registrar_ciencia_privacidade', { p_versao: versao });
    _privFechar();
    Components.Toast.success('Leitura registrada');
  } catch (e) { Components.Toast.error(_privMsg(e)); }
}

// ---------------------------------------------------------------- meus dados
const _privDataBR = (d) => (d ? formatarDataBR(String(d).slice(0, 10)) : '');
const _privTipoPedido = { acesso: 'Acesso aos dados', correcao: 'Correção de dado', exclusao: 'Encerramento de conta', outro: 'Outro pedido' };

async function privAbrirMeusDados() {
  document.getElementById('usuario-dropdown')?.classList.add('hidden');
  let md;
  try { md = await _rpcEtapa3('meus_dados'); } catch (e) { return Components.Toast.error(_privMsg(e)); }
  if (!md || !md.perfil) return Components.Toast.error('Meus dados não está disponível agora.');
  _privMeus = md;
  const p = md.perfil, e = escHtml;
  const linha = (r, v) => (v ? `<div class="priv-linha"><span>${e(r)}</span><span>${e(String(v))}</span></div>` : '');
  const ped = (md.pedidos || []).map(x => {
    const cor = x.status === 'atendido' ? 'priv-chip-ok' : (x.status === 'recusado' ? 'priv-chip-er' : '');
    const rot = x.status === 'aberto' ? `Resposta até ${_privDataBR(x.prazo_em)}` : (x.status === 'atendido' ? 'Atendido' : 'Recusado');
    return `<div class="priv-linha"><span>${e(_privTipoPedido[x.tipo] || x.tipo)}<br><small style="color:#64748b">Enviado em ${e(_privDataBR(x.criado_em))}${x.resposta && x.status !== 'aberto' ? ' · ' + e(x.resposta) : ''}</small></span><span class="priv-chip ${cor}">${e(rot)}</span></div>`;
  }).join('');
  const corpo = `
    ${linha('Nome', p.nome)}${linha('E-mail', p.email)}${linha('Telefone', p.telefone)}
    ${linha('Unidade · setor', [p.unidade, p.setor].filter(Boolean).join(' · '))}
    ${p.tipo === 'condutor' ? linha('CNH', p.cnh) + linha('Validade da CNH', _privDataBR(p.validade_cnh)) + linha('Placa', p.placa) : ''}
    ${linha('Ciência da política', p.privacidade_ciente_em ? `${_privDataBR(p.privacidade_ciente_em)}, versão ${p.privacidade_versao}` : '')}
    <div style="margin-top:12px;display:flex;flex-direction:column;gap:8px">
      <button type="button" class="kma-btn kma-btn-o" data-priv="baixar">Baixar meus dados (Excel)</button>
      <button type="button" class="kma-btn kma-btn-o" data-priv="corrigir">Corrigir um dado</button>
      <button type="button" class="kma-btn kma-btn-o" data-priv="outro">Outro pedido sobre meus dados</button>
      <button type="button" class="kma-btn kma-btn-o" data-priv="encerrar">Excluir ou anonimizar minha conta</button>
      <button type="button" class="kma-link" data-priv="politica">Ler a política de privacidade</button>
    </div>
    ${ped ? `<div class="kma-lab" style="margin-top:14px">Meus pedidos</div>${ped}` : ''}`;
  _privFolha('Meus dados', '', corpo, '', { voltar: true });
}

function _privBaixar() {
  _rpcEtapa3('exportar_meus_dados').then((dados) => {
    const nome = `meus-dados-markcarro-${dataLocalISO()}`;
    if (typeof XLSX === 'undefined') {
      const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome + '.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return;
    }
    const wb = XLSX.utils.book_new();
    const plano = (o) => { const r = {}; Object.entries(o || {}).forEach(([k, v]) => { r[k] = (v !== null && typeof v === 'object') ? JSON.stringify(v) : v; }); return r; };
    const perfil = Object.entries(dados.perfil || {}).map(([campo, valor]) => ({ campo, valor: (valor !== null && typeof valor === 'object') ? JSON.stringify(valor) : valor }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(perfil.length ? perfil : [{ campo: '', valor: '' }]), 'perfil');
    Object.entries(dados).forEach(([k, v]) => {
      if (k === 'perfil' || !Array.isArray(v)) return;
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(v.length ? v.map(plano) : [{ aviso: 'Sem registros' }]), k.slice(0, 31));
    });
    XLSX.writeFile(wb, nome + '.xlsx');
    Components.Toast.success('Arquivo gerado');
  }).catch((e) => Components.Toast.error(_privMsg(e)));
}

function _privAbrirPedido(tipo) {
  const corr = tipo === 'correcao';
  _privFolha(corr ? 'Corrigir um dado' : 'Outro pedido sobre meus dados',
    corr ? 'Diga qual dado está errado e qual é o valor certo.' : 'Peça acesso, informação sobre o tratamento ou outra providência.',
    `<label class="kma-lab" for="priv-detalhe">${corr ? 'Dado e valor correto' : 'Seu pedido'}</label>
     <textarea id="priv-detalhe" class="kma-area" rows="4" maxlength="1000" placeholder="${corr ? 'Ex.: telefone, o certo é (31) 99999-0000' : 'Escreva o que você precisa'}"></textarea>
     <div class="priv-aviso">Não inclua senhas nem dados de saúde. A resposta vem em até 15 dias.</div>`,
    `<div class="kma-rodape"><button type="button" class="kma-btn kma-btn-p" data-priv="enviar-pedido" data-t="${corr ? 'correcao' : 'outro'}">Enviar pedido</button><button type="button" class="kma-cancelar" data-priv="meus-dados">Cancelar</button></div>`);
  setTimeout(() => document.getElementById('priv-detalhe')?.focus(), 50);
}

async function _privEnviarPedido(tipo) {
  const d = (document.getElementById('priv-detalhe')?.value || '').trim();
  if (d.length < 5) return Components.Toast.error('Descreva o pedido.');
  try {
    await _rpcEtapa3('pedir_titular', { p_tipo: tipo, p_detalhe: d });
    Components.Toast.success('Pedido enviado');
    privAbrirMeusDados();
  } catch (e) { Components.Toast.error(_privMsg(e)); }
}

function _privAbrirEncerrar() {
  const md = _privMeus || {};
  const tipo = md.perfil && md.perfil.tipo;
  const fut = Number(md.viagens_futuras) || 0;
  const atrib = Number(md.viagens_atribuidas_futuras) || 0;
  const ate = md.viagens_futuras_ate ? _privDataBR(md.viagens_futuras_ate) : '';
  const prazo = escHtml(_privPrazo(_privInfo || {}, 'guarda_solicitacoes_anos', 'anos', 5));
  let bloqueio = '';
  if (tipo === 'admin') bloqueio = 'Conta de administrador é encerrada pelo administrador do sistema. Fale com ele.';
  else if (tipo === 'condutor' && atrib > 0) bloqueio = `Você tem ${atrib} viage${atrib > 1 ? 'ns' : 'm'} atribuída${atrib > 1 ? 's' : ''}. Peça ao administrador para redistribuí-la${atrib > 1 ? 's' : ''} antes de encerrar a conta.`;
  const opcoes = fut > 0 ? `
    <div class="kma-lab">Você tem ${fut} viage${fut > 1 ? 'ns' : 'm'} agendada${fut > 1 ? 's' : ''}</div>
    <label class="priv-opcao"><input type="radio" name="priv-op" value="cancelar" checked><span><b>Cancelar agora</b><small>O motorista e o gestor recebem aviso do cancelamento.</small></span></label>
    <label class="priv-opcao"><input type="radio" name="priv-op" value="aguardar"><span><b>Manter as viagens${ate ? ' até ' + escHtml(ate) : ''}</b><small>As viagens acontecem normalmente. O card mostra "Pessoa removida" e o telefone do setor.</small></span></label>` : '';
  _privFolha('Excluir minha conta', '', `
    <div class="priv-sec" style="padding:10px 14px"><b style="font-size:14px">O que sai agora</b><div class="priv-txt" style="padding:4px 0 0">Telefone, CNH e validade, e o acesso ao app. A conta fica desativada.</div></div>
    <div class="priv-sec" style="padding:10px 14px"><b style="font-size:14px">O que fica guardado</b><div class="priv-txt" style="padding:4px 0 0">Viagens já realizadas, km e avaliações ficam por ${prazo}, por exigência de prestação de contas. Só admin e gestor veem o seu nome nelas. Passado o prazo, o nome é removido.</div></div>
    ${bloqueio ? `<div class="priv-aviso priv-aviso-am">${escHtml(bloqueio)}</div>` : `${opcoes}
    <label class="kma-lab" for="priv-senha">Confirme sua senha</label>
    <div class="kma-campo"><input id="priv-senha" type="password" autocomplete="current-password" placeholder="Sua senha"></div>`}`,
    `<div class="kma-rodape">${bloqueio ? '' : '<button type="button" class="kma-btn kma-btn-p priv-btn-perigo" data-priv="encerrar-ok">Encerrar minha conta</button>'}<button type="button" class="kma-cancelar" data-priv="meus-dados">Voltar</button></div>`, { voltar: false });
}

async function _privEncerrarOk() {
  const senha = document.getElementById('priv-senha')?.value || '';
  if (!senha) return Components.Toast.error('Digite sua senha para confirmar.');
  const op = document.querySelector('input[name="priv-op"]:checked')?.value || 'aguardar';
  const btn = document.querySelector('[data-priv="encerrar-ok"]');
  if (btn) btn.disabled = true;
  try {
    try { await supabaseLogin(usuarioAtual.email, senha); } catch (e) { throw new Error('Senha incorreta.'); }
    const r = await _rpcEtapa3('excluir_minha_conta', { p_opcao: op });
    _privFechar();
    Components.Toast.success(`Conta encerrada. Viagens canceladas: ${r.canceladas || 0}. Mantidas: ${r.mantidas || 0}.`, 8000);
    setTimeout(() => { try { fazerLogout(); } catch (e) { location.reload(); } }, 1200);
  } catch (e) {
    if (btn) btn.disabled = false;
    Components.Toast.error(_privMsg(e));
  }
}

// ---------------------------------------------------------------- ouvintes
document.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-priv]');
  if (!el) return;
  const a = el.getAttribute('data-priv');
  if (el.tagName === 'A') ev.preventDefault();
  switch (a) {
    case 'politica': privAbrirPolitica(); break;
    case 'meus-dados': privAbrirMeusDados(); break;
    case 'fechar': _privFechar(); break;
    case 'ciente': _privRegistrarCiencia(Number(el.getAttribute('data-v'))); break;
    case 'baixar': _privBaixar(); break;
    case 'corrigir': _privAbrirPedido('correcao'); break;
    case 'outro': _privAbrirPedido('outro'); break;
    case 'enviar-pedido': _privEnviarPedido(el.getAttribute('data-t')); break;
    case 'encerrar': _privAbrirEncerrar(); break;
    case 'encerrar-ok': _privEncerrarOk(); break;
    default: break;
  }
});

window.privInfo = privInfo;
window.privAbrirPolitica = privAbrirPolitica;
window.privAbrirMeusDados = privAbrirMeusDados;
window.privVerificarCiencia = privVerificarCiencia;
window.privSecoes = privSecoes;
