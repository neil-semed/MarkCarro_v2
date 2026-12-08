// ============================================================
// MARKCARRO - Página: Secretarias (só superadmin) + identidade da secretaria
// ============================================================
// 1) Identidade: o nome/sigla da secretaria da pessoa logada acompanha as
//    telas (topo, título da aba, cabeçalho de PDF/Excel via CONFIG.ORGAO).
//    Quem usa o sistema só enxerga dados e opções da própria secretaria -
//    isso é garantido pelo banco (RLS); aqui é só a parte visível.
// 2) Tela "Secretarias": lista, cadastro/edição, recursos, relatórios
//    liberados, primeiro Admin e ponto de partida (vazia ou copiada).

const TIPOS_VEICULO_SECRETARIA = ['Carro', 'Van', 'Ônibus', 'Motocicleta'];
let cacheSecretarias = [];
let secretariaEmEdicao = null;      // null = nova

function _secEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- identidade da secretaria nas telas ----------

// Antes da etapa 2 (ou se o banco ainda não tem a função) não há objeto
// "secretaria" - nesse caso tudo segue como sempre foi (SEMED).
function agendaCombinadaAtiva() {
  const s = usuarioAtual && usuarioAtual.secretaria;
  return s ? !!s.agenda_combinada : true;
}
window.agendaCombinadaAtiva = agendaCombinadaAtiva;

function aplicarIdentidadeSecretaria() {
  const s = usuarioAtual && usuarioAtual.secretaria;
  const municipio = CONFIG.MUNICIPIO || 'Nova Lima';
  if (s && s.sigla) {
    CONFIG.ORGAO = `${s.sigla} ${municipio}`;
    document.title = `MarkCarro - ${CONFIG.ORGAO}`;
    const sub = document.getElementById('header-subtitle');
    if (sub) { sub.textContent = CONFIG.ORGAO; sub.title = s.nome || ''; }
    const marca = document.getElementById('header-marca-texto-solicitante');
    if (marca) marca.textContent = `MarkCarro · ${s.sigla}`;
  }
  document.querySelectorAll('.js-secretaria-atual').forEach(el => { el.value = s ? `${s.sigla ? s.sigla + ' - ' : ''}${s.nome || ''}` : ''; });
  const adm = String(usuarioAtual?.tipo || '').toLowerCase() === 'admin';
  document.getElementById('btn-agenda-combinada')?.classList.toggle('hidden', !(adm && agendaCombinadaAtiva()));
  document.getElementById('btn-gerenciar-secretarias')?.classList.toggle('hidden', !(adm && usuarioAtual?.superadmin));
  prepararSeletorSecretariaTopo();
  window.atualizarTopoMarcaA?.();
}
window.aplicarIdentidadeSecretaria = aplicarIdentidadeSecretaria;

// Busca no banco a secretaria em uso. Devolve 'ok' ou 'bloqueada'.
async function carregarIdentidadeSecretaria() {
  let info = null;
  try { info = await minhaSecretariaInfo(); } catch (e) { console.warn('Secretaria: função ainda não disponível no banco.', e); }
  if (!info || !usuarioAtual) return 'ok';
  usuarioAtual.secretaria = info;
  usuarioAtual.superadmin = !!info.superadmin;
  if (info.ativo === false && !info.superadmin) return 'bloqueada';
  aplicarIdentidadeSecretaria();
  return 'ok';
}
window.carregarIdentidadeSecretaria = carregarIdentidadeSecretaria;

// Sessão restaurada (recarregou a página / "manter conectado"): confere de novo
// se a secretaria continua ativa e atualiza o nome mostrado.
async function verificarSecretariaDaSessao() {
  if (!usuarioAtual) return;
  const estado = await carregarIdentidadeSecretaria();
  if (estado === 'bloqueada') {
    const nome = usuarioAtual?.secretaria?.nome || 'sua secretaria';
    await fazerLogout();
    Components.Toast.error(`O acesso de ${nome} está desativado. Procure o gestor do sistema.`);
    return;
  }
  salvarSessao();
}
window.verificarSecretariaDaSessao = verificarSecretariaDaSessao;

// ---------- seletor de secretaria no topo (só superadmin) ----------

async function prepararSeletorSecretariaTopo() {
  const sel = document.getElementById('header-secretaria-select');
  const sub = document.getElementById('header-subtitle');
  if (!sel) return;
  if (!usuarioAtual?.superadmin) { sel.classList.add('hidden'); sub?.classList.remove('hidden'); return; }
  try {
    const lista = await listarSecretariasResumo();
    cacheSecretarias = lista || [];
    const atual = usuarioAtual.secretaria?.id;
    sel.innerHTML = cacheSecretarias.map(s => `<option value="${s.id}"${s.id === atual ? ' selected' : ''}>${_secEsc(s.sigla)} ${_secEsc(CONFIG.MUNICIPIO || 'Nova Lima')}${s.ativo ? '' : ' (desativada)'}</option>`).join('');
    if (cacheSecretarias.length > 1) { sel.classList.remove('hidden'); sub?.classList.add('hidden'); }
    else { sel.classList.add('hidden'); sub?.classList.remove('hidden'); }
  } catch (e) { console.warn('Seletor de secretaria:', e); }
}

async function trocarSecretariaDoHeader(valor) {
  const id = parseInt(valor, 10);
  if (!id || id === usuarioAtual?.secretaria?.id) return;
  await trocarParaSecretaria(id);
}
window.trocarSecretariaDoHeader = trocarSecretariaDoHeader;

async function trocarParaSecretaria(id) {
  try {
    await trocarSecretariaAtiva(id);
    const info = await minhaSecretariaInfo();
    usuarioAtual.secretaria = info;
    salvarSessao();
    Components.Toast.success(`Agora você trabalha em ${info.nome}.`);
    setTimeout(() => location.reload(), 600);      // recarrega para nenhuma tela guardar dados da outra secretaria
  } catch (e) {
    console.error('Erro ao trocar de secretaria:', e);
    Components.Toast.error('Não foi possível trocar de secretaria: ' + (e.message || e));
    prepararSeletorSecretariaTopo();
  }
}
window.trocarParaSecretaria = trocarParaSecretaria;

// ---------- tela Secretarias ----------

async function carregarGerenciarSecretarias() {
  if (!usuarioAtual?.superadmin) {
    Components.Toast.error('Apenas o superadmin acessa as secretarias.');
    return;
  }
  mostrarListaSecretarias();
  const alvo = document.getElementById('secretarias-lista');
  alvo.innerHTML = '<p class="text-center text-slate-500 py-8">Carregando...</p>';
  try {
    cacheSecretarias = (await listarSecretariasResumo()) || [];
    renderizarListaSecretarias();
  } catch (e) {
    console.error('Erro ao carregar secretarias:', e);
    alvo.innerHTML = `<div class="text-center text-red-500 py-8">Erro ao carregar secretarias.<br><span class="text-xs text-slate-500">${_secEsc(e.message || '')}</span><br><button class="btn-outline text-xs py-1.5 px-2.5 mt-2" onclick="carregarGerenciarSecretarias()">Tentar de novo</button></div>`;
  }
}
window.carregarGerenciarSecretarias = carregarGerenciarSecretarias;

function mostrarListaSecretarias() {
  document.getElementById('secretarias-vista-lista')?.classList.remove('hidden');
  document.getElementById('secretarias-vista-form')?.classList.add('hidden');
}

function _resumoRecursos(s) {
  const partes = [];
  if (s.agenda_combinada) partes.push('Agenda combinada');
  if (s.gestora_frota) partes.push('Gestora de frota');
  partes.push((s.tipos_veiculo || []).join(', ') || 'sem veículos');
  return partes.join(' · ');
}

function renderizarListaSecretarias() {
  const alvo = document.getElementById('secretarias-lista');
  if (!cacheSecretarias.length) {
    alvo.innerHTML = '<p class="text-center text-slate-500 py-8">Nenhuma secretaria cadastrada.</p>';
    return;
  }
  const situacao = s => `<span class="badge ${s.ativo ? 'badge-confirmada' : 'badge-cancelada'}">${s.ativo ? 'Ativa' : 'Desativada'}</span>`;
  const emUso = s => s.em_uso ? ' <span class="badge badge-em-analise">em uso</span>' : '';
  const acoes = s => `<div class="flex flex-wrap gap-2">
      <button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="editarSecretaria(${s.id})">Editar</button>
      ${s.em_uso ? '' : `<button class="btn-outline text-xs py-1.5 px-2.5" onclick="trocarParaSecretaria(${s.id})">Trabalhar nesta</button>`}
    </div>`;

  const linhas = cacheSecretarias.map(s => `
    <tr>
      <td class="table-td"><div class="font-medium text-slate-900">${_secEsc(s.nome)}${emUso(s)}</div><div class="text-xs text-slate-500">${_secEsc(s.sigla)}</div></td>
      <td class="table-td">${s.usuarios}</td>
      <td class="table-td">${s.admins}</td>
      <td class="table-td">${s.viagens_mes}</td>
      <td class="table-td text-xs">${_secEsc(_resumoRecursos(s))}</td>
      <td class="table-td">${situacao(s)}</td>
      <td class="table-td">${acoes(s)}</td>
    </tr>`).join('');

  const cartoes = cacheSecretarias.map(s => `
    <div class="border border-slate-200 rounded-lg p-3 bg-white">
      <div class="flex items-start justify-between gap-2">
        <div><div class="font-semibold text-slate-900">${_secEsc(s.nome)}${emUso(s)}</div><div class="text-xs text-slate-500">${_secEsc(s.sigla)}</div></div>
        ${situacao(s)}
      </div>
      <dl class="grid grid-cols-3 gap-2 text-center mt-3">
        <div><dt class="text-xs text-slate-500">Usuários</dt><dd class="text-base font-semibold text-slate-900">${s.usuarios}</dd></div>
        <div><dt class="text-xs text-slate-500">Admins</dt><dd class="text-base font-semibold text-slate-900">${s.admins}</dd></div>
        <div><dt class="text-xs text-slate-500">Viagens no mês</dt><dd class="text-base font-semibold text-slate-900">${s.viagens_mes}</dd></div>
      </dl>
      <p class="text-xs text-slate-600 mt-2">${_secEsc(_resumoRecursos(s))}</p>
      <div class="mt-3">${acoes(s)}</div>
    </div>`).join('');

  alvo.innerHTML = `
    <div class="hidden sm:block table-container" style="overflow-x:auto;">
      <table class="w-full text-sm" style="border-collapse:collapse;">
        <thead><tr>
          <th class="table-th">Secretaria</th><th class="table-th">Usuários</th><th class="table-th">Admins</th>
          <th class="table-th">Viagens no mês</th><th class="table-th">Recursos</th><th class="table-th">Situação</th><th class="table-th">Ações</th>
        </tr></thead>
        <tbody>${linhas}</tbody>
      </table>
    </div>
    <div class="sm:hidden space-y-3">${cartoes}</div>`;
}

// ---------- formulário ----------

function novaSecretaria() { abrirFormSecretaria(null); }
window.novaSecretaria = novaSecretaria;

function editarSecretaria(id) {
  const s = cacheSecretarias.find(x => x.id === id);
  if (s) abrirFormSecretaria(s);
}
window.editarSecretaria = editarSecretaria;

function _val(id) { return document.getElementById(id); }

function abrirFormSecretaria(s) {
  secretariaEmEdicao = s;
  document.getElementById('secretarias-vista-lista').classList.add('hidden');
  document.getElementById('secretarias-vista-form').classList.remove('hidden');
  document.getElementById('secretaria-titulo-form').textContent = s ? `Editar ${s.sigla}` : 'Nova secretaria';

  _val('sec-nome').value = s?.nome || '';
  _val('sec-sigla').value = s?.sigla || '';
  _val('sec-endereco').value = s?.endereco || '';
  _val('sec-telefone').value = s?.telefone || '';
  _val('sec-email').value = s?.email || '';
  _val('sec-agenda').checked = !!s?.agenda_combinada;
  _val('sec-gestora').checked = !!s?.gestora_frota;
  _val('sec-edita-outras').checked = false;
  alternarEditaOutrasSecretaria();
  if (s && s.gestora_frota && typeof _sb !== 'undefined' && _sb) {
    _sb.from('secretarias').select('frota_edita_outras').eq('id', s.id).maybeSingle()
      .then(({ data }) => { if (secretariaEmEdicao === s && data) { _val('sec-edita-outras').checked = !!data.frota_edita_outras; s._editaOutras = !!data.frota_edita_outras; } })
      .catch(() => {});
  }
  const tipos = s ? (s.tipos_veiculo || []) : TIPOS_VEICULO_SECRETARIA;
  document.querySelectorAll('.sec-tipo').forEach(cb => { cb.checked = tipos.includes(cb.value); });
  _val('sec-ativa').checked = s ? !!s.ativo : true;
  document.getElementById('sec-bloco-situacao').classList.toggle('hidden', !s);

  // relatórios de outras secretarias
  const outras = cacheSecretarias.filter(x => !s || x.id !== s.id);
  const lib = new Set(s?.liberadas || []);
  document.getElementById('sec-liberadas').innerHTML = outras.length
    ? outras.map(o => `<label class="flex items-center gap-2 text-sm text-slate-700 py-1"><input type="checkbox" class="sec-liberada" value="${o.id}"${lib.has(o.id) ? ' checked' : ''}> ${_secEsc(o.nome)} <span class="text-xs text-slate-500">(${_secEsc(o.sigla)})</span></label>`).join('')
    : '<p class="text-sm text-slate-500">Ainda não há outras secretarias.</p>';

  // primeiro Admin: na criação, ou na edição se a secretaria ainda não tem Admin
  const mostrarAdmin = !s || s.admins === 0;
  document.getElementById('sec-bloco-admin').classList.toggle('hidden', !mostrarAdmin);
  document.getElementById('sec-admin-titulo').textContent = s ? 'Esta secretaria ainda não tem Admin' : 'Primeiro Admin';
  ['sec-admin-nome', 'sec-admin-email', 'sec-admin-senha'].forEach(i => { _val(i).value = ''; });

  // ponto de partida: só ao criar
  document.getElementById('sec-bloco-partida').classList.toggle('hidden', !!s);
  document.querySelector('input[name="sec-partida"][value="vazia"]').checked = true;
  const selCopia = _val('sec-copiar-de');
  selCopia.innerHTML = cacheSecretarias.map(o => `<option value="${o.id}">${_secEsc(o.nome)} (${_secEsc(o.sigla)})</option>`).join('');
  alternarPartidaSecretaria();
  window.scrollTo(0, 0);
}

function alternarEditaOutrasSecretaria() {
  const ligada = _val('sec-gestora').checked && !!usuarioAtual?.superadmin;
  document.getElementById('sec-bloco-edita-outras').classList.toggle('hidden', !ligada);
}
window.alternarEditaOutrasSecretaria = alternarEditaOutrasSecretaria;

function alternarPartidaSecretaria() {
  const copiar = document.querySelector('input[name="sec-partida"]:checked')?.value === 'copiar';
  document.getElementById('sec-copiar-de-wrap').classList.toggle('hidden', !copiar);
}
window.alternarPartidaSecretaria = alternarPartidaSecretaria;

function cancelarFormSecretaria() { secretariaEmEdicao = null; mostrarListaSecretarias(); }
window.cancelarFormSecretaria = cancelarFormSecretaria;

async function salvarFormSecretaria() {
  const s = secretariaEmEdicao;
  const dados = {
    nome: _val('sec-nome').value.trim(),
    sigla: _val('sec-sigla').value.trim(),
    endereco: _val('sec-endereco').value.trim(),
    telefone: _val('sec-telefone').value.trim(),
    email: _val('sec-email').value.trim().toLowerCase(),
    agenda_combinada: _val('sec-agenda').checked,
    gestora_frota: _val('sec-gestora').checked,
    tipos_veiculo: Array.from(document.querySelectorAll('.sec-tipo:checked')).map(cb => cb.value),
    ativo: s ? _val('sec-ativa').checked : true
  };
  if (!dados.nome) return Components.Toast.error('Informe o nome da secretaria.');
  if (!dados.sigla) return Components.Toast.error('Informe a sigla da secretaria.');
  if (!dados.tipos_veiculo.length) return Components.Toast.error('Marque ao menos um tipo de veículo.');
  if (dados.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dados.email)) return Components.Toast.error('E-mail de contato inválido.');

  const liberadas = Array.from(document.querySelectorAll('.sec-liberada:checked')).map(cb => parseInt(cb.value, 10));

  const adminVisivel = !document.getElementById('sec-bloco-admin').classList.contains('hidden');
  const admin = {
    nome: _val('sec-admin-nome').value.trim(),
    email: _val('sec-admin-email').value.trim().toLowerCase(),
    senha: _val('sec-admin-senha').value
  };
  const querAdmin = adminVisivel && (admin.nome || admin.email || admin.senha);
  if (querAdmin) {
    if (!admin.nome || !admin.email || !admin.senha) return Components.Toast.error('Para criar o Admin, preencha nome, e-mail e senha provisória.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(admin.email)) return Components.Toast.error('E-mail do Admin inválido.');
    if (admin.senha.length < 6) return Components.Toast.error('A senha provisória precisa de ao menos 6 caracteres.');
  }

  if (s && s.ativo && !dados.ativo) {
    const ok = confirm(`Desativar ${s.nome}?\n\nOs ${s.usuarios} usuários dela ficam sem acesso no próximo acesso. Nada é apagado, e você pode reativar quando quiser.`);
    if (!ok) return;
  }

  let copiarDe = null;
  if (!s && document.querySelector('input[name="sec-partida"]:checked')?.value === 'copiar') {
    copiarDe = parseInt(_val('sec-copiar-de').value, 10) || null;
  }

  const btn = document.getElementById('btn-salvar-secretaria');
  btn.disabled = true;
  try {
    const id = await salvarSecretariaRpc(s ? s.id : null, dados, liberadas, copiarDe);
    // Etapa 13: permissão da gestora de frota para editar condutores de outras secretarias (só superadmin)
    const querEdita = dados.gestora_frota && _val('sec-edita-outras').checked;
    if (usuarioAtual?.superadmin && dados.gestora_frota && (querEdita || (s && s._editaOutras))) {
      try { await definirFrotaEditaOutras(s ? s.id : id, querEdita); }
      catch (e) { console.error('Permissão de editar condutores:', e); Components.Toast.warning('Secretaria salva, mas a permissão de editar condutores de outras secretarias não foi gravada: ' + (e.message || e), 9000); }
    }
    let avisoAdmin = '';
    if (querAdmin) {
      try {
        const r = await criarUsuarioComoAdmin(admin.email, admin.senha, { tipo: 'admin', nome: admin.nome, secretaria_id: id });
        if (r.contaAdotada) throw new Error('Este e-mail já tem conta no sistema. Use outro e-mail para o Admin.');
        await adminUpsertPerfil(r.user.id, { tipo: 'admin', email: admin.email, nome: admin.nome, secretaria_id: id });
        try { await adminConfirmarEmail(r.user.id); } catch (e) { console.error('Confirmar e-mail (não bloqueia):', e); }
      } catch (e) {
        console.error('Erro ao criar o Admin da secretaria:', e);
        avisoAdmin = ' A secretaria foi salva, mas o Admin não foi criado: ' + (e.message || e) + ' Abra a secretaria em Editar e tente de novo.';
      }
    }
    if (avisoAdmin) Components.Toast.warning((s ? 'Secretaria salva.' : 'Secretaria criada.') + avisoAdmin, 9000);
    else Components.Toast.success(s ? 'Secretaria salva!' : 'Secretaria criada!');
    secretariaEmEdicao = null;
    await carregarGerenciarSecretarias();
    if (usuarioAtual?.secretaria?.id === id) { await carregarIdentidadeSecretaria(); salvarSessao(); }
    else prepararSeletorSecretariaTopo();
  } catch (e) {
    console.error('Erro ao salvar secretaria:', e);
    Components.Toast.error('Erro: ' + (e.message || e));
  } finally {
    btn.disabled = false;
  }
}
window.salvarFormSecretaria = salvarFormSecretaria;
