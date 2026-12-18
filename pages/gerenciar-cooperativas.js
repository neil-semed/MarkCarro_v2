// ============================================================
// MARKCARRO - Página: Gerenciar Cooperativas
// ============================================================
// Cadastro de Cooperativa (nome, e-mail, telefone) - usada no dropdown
// "Cooperativa" da tela Gerenciar Condutores, pra vincular cada
// condutor/motorista à cooperativa dele. Estrutura igual à tela de
// Gerenciar Unidades (mesmo padrão de formulário + tabela + Editar/
// Bloquear), só com os campos da Cooperativa.

let cacheCooperativasGerenciar = [];
let cacheEspelhosCoop = [];          // [{cooperativa_id, secretaria_id}] visíveis para esta secretaria

async function carregarGerenciarCooperativas() {
  const tbody = document.getElementById('tb-cooperativas');
  Components.Loading.show(tbody);
  try {
    const [cooperativas, espelhos] = await Promise.all([listarTodasCooperativas(), listarEspelhosCooperativas().catch(() => [])]);
    cacheCooperativasGerenciar = cooperativas || [];
    cacheEspelhosCoop = espelhos || [];
    preencherFiltroCooperativas();
    aplicarFiltroCooperativas();
    aplicarModoConsultaTela('gerenciar-cooperativas', 'form-cooperativa');
  } catch (e) {
    // Antes, um erro aqui (ex: a tabela "cooperativas" ainda não criada no
    // Supabase - rode supabase_criar_cooperativas.sql - ou RLS bloqueando)
    // só mostrava um Toast e deixava a tabela travada no spinner de
    // "Carregando..." pra sempre, já que nada reescrevia o conteúdo do
    // tbody depois disso.
    console.error('Erro ao carregar cooperativas:', e);
    tbody.innerHTML = `<tr><td colspan="5" class="text-center text-red-500 py-8">Erro ao carregar cooperativas.<br><span class="text-xs text-slate-500">${escHtml(e.message || '')}</span><br><button class="btn-outline text-xs py-1.5 px-2.5 mt-2" onclick="carregarGerenciarCooperativas()">Tentar de novo</button></td></tr>`;
    Components.Toast.error('Erro ao carregar cooperativas');
  }
}

function preencherFiltroCooperativas() {
  const sel = document.getElementById('filtro-cooperativa-lista');
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">Todas as Cooperativas</option>' + cacheCooperativasGerenciar
    .slice().sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
    .map(c => `<option value="${c.id}">${String(c.nome || '').replace(/</g, '&lt;')}</option>`).join('');
  sel.value = cacheCooperativasGerenciar.some(c => String(c.id) === atual) ? atual : '';
}

function aplicarFiltroCooperativas() {
  const id = document.getElementById('filtro-cooperativa-lista')?.value || '';
  renderizarTabelaCooperativas(id ? cacheCooperativasGerenciar.filter(c => String(c.id) === id) : cacheCooperativasGerenciar);
}

function limparFiltrosCooperativas() {
  const sel = document.getElementById('filtro-cooperativa-lista');
  if (sel) sel.value = '';
  aplicarFiltroCooperativas();
}
window.aplicarFiltroCooperativas = aplicarFiltroCooperativas;
window.limparFiltrosCooperativas = limparFiltrosCooperativas;

function renderizarTabelaCooperativas(cooperativas) {
  const tbody = document.getElementById('tb-cooperativas');
  if (!cooperativas.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="text-center text-slate-500 py-8">Nenhuma cooperativa cadastrada</td></tr>';
    return;
  }

  const minha = usuarioAtual?.secretaria?.id;
  const superadmin = !!usuarioAtual?.superadmin;
  tbody.innerHTML = cooperativas.map(c => {
    const deFora = minha != null && c.secretaria_id !== minha;                 // espelhada por outra secretaria
    const qtdEspelhos = cacheEspelhosCoop.filter(e => e.cooperativa_id === c.id).length;
    const selo = deFora
      ? '<span class="badge badge-pendente ml-1" title="Cadastrada em outra secretaria e compartilhada com a sua">Compartilhada</span>'
      : (qtdEspelhos ? `<span class="badge badge-pendente ml-1" title="Espelhada em ${qtdEspelhos} outra(s) secretaria(s)">Espelhada em ${qtdEspelhos}</span>` : '');
    let acoes;
    if (deFora) acoes = '<span class="text-xs text-slate-500">Só consulta</span>';
    else if (qtdEspelhos && !superadmin) acoes = '<span class="text-xs text-slate-500">Só o superadmin edita</span>';
    else acoes = `
        <div class="flex flex-wrap gap-2">
          <button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="editarCooperativa(${c.id})">Editar</button>
          <button class="${c.ativo ? 'btn-danger' : 'btn-success'} text-xs py-1.5 px-2.5" onclick="alternarAtivoCooperativa(${c.id}, ${!c.ativo})">${c.ativo ? 'Bloquear' : 'Ativar'}</button>
          ${superadmin ? `<button class="btn-outline text-xs py-1.5 px-2.5" onclick="abrirEspelharCooperativa(${c.id})">Espelhar</button>` : ''}
        </div>`;
    return `
    <tr>
      <td class="table-td">${escHtml(c.nome)}${selo}</td>
      <td class="table-td">${escHtml(c.email || '')}</td>
      <td class="table-td">${escHtml(c.telefone || '')}</td>
      <td class="table-td"><span class="badge ${c.ativo ? 'badge-confirmada' : 'badge-cancelada'}">${c.ativo ? 'Ativa' : 'Bloqueada'}</span></td>
      <td class="table-td">${acoes}</td>
    </tr>`;
  }).join('');
}

// Superadmin: escolhe em quais outras secretarias a cooperativa aparece (espelho).
// Uma secretaria só pode ser retirada se não tiver condutores ligados à cooperativa.
async function abrirEspelharCooperativa(id) {
  if (!usuarioAtual?.superadmin) return;
  if (!usuarioPodeEditarTela('gerenciar-cooperativas')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  const c = cacheCooperativasGerenciar.find(x => x.id === id);
  if (!c) return;
  let secs, atual;
  try {
    const [resumo, compart] = await Promise.all([listarSecretariasResumo(), listarCooperativasCompartilhamento()]);
    secs = (resumo || []).filter(s => s.id !== c.secretaria_id && s.ativo);
    atual = new Set(((compart || []).find(x => x.id === id) || {}).compartilhadas || []);
  } catch (e) {
    return Components.Toast.error(e.message || 'Erro ao carregar as secretarias');
  }
  if (!secs.length) return Components.Toast.warning('Não há outras secretarias ativas.');
  const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const overlay = Components.Modal.show(`
    <p class="text-sm text-slate-600 mb-3">Marque as secretarias que também usam <b>${esc(c.nome)}</b>. Só você (superadmin) edita uma cooperativa espelhada.</p>
    <div class="space-y-1 max-h-72 overflow-y-auto">
      ${secs.map(s => `<label class="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" class="espelho-sec" value="${s.id}" ${atual.has(s.id) ? 'checked' : ''}> ${esc(s.sigla)} - ${esc(s.nome)}</label>`).join('')}
    </div>`, {
    title: 'Espelhar cooperativa',
    footer: '<button type="button" id="espelho-cancelar" class="btn-outline text-sm py-2 px-4">Cancelar</button><button type="button" id="espelho-salvar" class="btn-primary text-sm py-2 px-4">Salvar</button>'
  });
  overlay.querySelector('#espelho-cancelar').onclick = () => overlay.remove();
  overlay.querySelector('#espelho-salvar').onclick = async () => {
    const marcadas = [...overlay.querySelectorAll('.espelho-sec:checked')].map(i => parseInt(i.value, 10));
    const btn = overlay.querySelector('#espelho-salvar'); btn.disabled = true;
    try {
      await compartilharCooperativa(id, marcadas);
      overlay.remove();
      Components.Toast.success('Espelhamento salvo!');
      carregarGerenciarCooperativas();
    } catch (e) {
      btn.disabled = false;
      Components.Toast.error(e.message || 'Erro ao salvar o espelhamento', 8000);
    }
  };
}
window.abrirEspelharCooperativa = abrirEspelharCooperativa;

function limparFormCooperativa() {
  document.getElementById('form-cooperativa').reset();
  document.getElementById('cooperativa-id-edicao').value = '';
  document.getElementById('titulo-form-cooperativa').textContent = 'Nova Cooperativa';
  document.getElementById('btn-cancelar-edicao-cooperativa').classList.add('hidden');
}

function editarCooperativa(id) {
  if (!usuarioPodeEditarTela('gerenciar-cooperativas')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  const c = cacheCooperativasGerenciar.find(x => String(x.id) === String(id));
  if (!c) return;

  document.getElementById('cooperativa-id-edicao').value = c.id;
  document.getElementById('cooperativa-nome').value = c.nome;
  document.getElementById('cooperativa-email').value = c.email || '';
  document.getElementById('cooperativa-telefone').value = c.telefone || '';

  document.getElementById('titulo-form-cooperativa').textContent = 'Editar Cooperativa';
  document.getElementById('btn-cancelar-edicao-cooperativa').classList.remove('hidden');
  document.getElementById('form-cooperativa').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function salvarCooperativa() {
  if (!usuarioPodeEditarTela('gerenciar-cooperativas')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');

  const idEdicao = document.getElementById('cooperativa-id-edicao').value;
  const dados = {
    nome: document.getElementById('cooperativa-nome').value.trim(),
    email: document.getElementById('cooperativa-email').value.trim() || null,
    telefone: document.getElementById('cooperativa-telefone').value.trim() || null
  };

  if (!dados.nome) return Components.Toast.error('Informe o nome da Cooperativa');

  try {
    if (idEdicao) {
      await atualizarCooperativa(idEdicao, dados);
      Components.Toast.success('Cooperativa atualizada!');
    } else {
      await criarCooperativa(dados);
      Components.Toast.success('Cooperativa cadastrada!');
    }
    limparFormCooperativa();
    carregarGerenciarCooperativas();
  } catch (e) {
    Components.Toast.error('Erro: ' + e.message);
  }
}

async function alternarAtivoCooperativa(id, ativar) {
  if (!usuarioPodeEditarTela('gerenciar-cooperativas')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  try {
    await atualizarCooperativa(id, { ativo: ativar });
    Components.Toast.success(ativar ? 'Cooperativa ativada!' : 'Cooperativa bloqueada!');
    carregarGerenciarCooperativas();
  } catch (e) {
    Components.Toast.error('Erro ao alterar');
  }
}

// Expor globalmente
window.carregarGerenciarCooperativas = carregarGerenciarCooperativas;
window.salvarCooperativa = salvarCooperativa;
window.limparFormCooperativa = limparFormCooperativa;
window.editarCooperativa = editarCooperativa;
window.alternarAtivoCooperativa = alternarAtivoCooperativa;
