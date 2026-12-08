// ============================================================
// MARKCARRO - Página: Gerenciar Locais (menu Cadastros)
// ============================================================
// Locais são as opções de origem/destino da lista da Nova Solicitação.
// O endereço é fixo aqui: nas viagens NOVAS, o botão "Ver mapa" usa o
// endereço do local escolhido (o banco guarda uma cópia na própria viagem).
// Local sem endereço herda o da Unidade de mesmo nome (SQL 11); sem nenhum dos dois = sem botão. "Outro local" digitado = busca o texto digitado.

let cacheLocaisGerenciar = [];

function _locEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function carregarGerenciarLocais() {
  const tbody = document.getElementById('tb-locais');
  Components.Loading.show(tbody);
  fecharModalLocal();
  try {
    cacheLocaisGerenciar = await listarLocais() || [];
    aplicarFiltroLocais();
    aplicarModoConsultaTela('gerenciar-locais', ['form-local', 'btn-novo-local']);
  } catch (e) {
    console.error('Erro ao carregar locais:', e);
    tbody.innerHTML = `<tr><td colspan="3" class="text-center text-red-500 py-8">Erro ao carregar locais. <button class="btn-outline text-xs py-1.5 px-2.5 ml-2" onclick="carregarGerenciarLocais()">Tentar de novo</button></td></tr>`;
    Components.Toast.error('Erro ao carregar locais');
  }
}

function aplicarFiltroLocais() {
  const busca = (document.getElementById('filtro-local-busca')?.value || '').trim().toLowerCase();
  const sit = document.getElementById('filtro-local-situacao')?.value || '';
  const lista = cacheLocaisGerenciar.filter(l => {
    const tem = !!String(l.endereco || '').trim();
    if (sit === 'sem' && tem) return false;
    if (sit === 'com' && !tem) return false;
    if (busca && !`${l.nome || ''} ${l.endereco || ''}`.toLowerCase().includes(busca)) return false;
    return true;
  });
  const sem = cacheLocaisGerenciar.filter(l => !String(l.endereco || '').trim()).length;
  const resumo = document.getElementById('locais-resumo');
  if (resumo) resumo.textContent = `${cacheLocaisGerenciar.length} locais, ${sem} sem endereço`;
  renderizarTabelaLocais(lista);
}

function limparFiltrosLocais() {
  const b = document.getElementById('filtro-local-busca'); if (b) b.value = '';
  const s = document.getElementById('filtro-local-situacao'); if (s) s.value = '';
  aplicarFiltroLocais();
}

function renderizarTabelaLocais(lista) {
  const box = document.getElementById('tb-locais');
  if (!lista.length) {
    box.innerHTML = '<tr><td colspan="3" class="text-center text-slate-500 py-8">Nenhum local encontrado</td></tr>';
    return;
  }
  box.innerHTML = lista.map(l => {
    const end = String(l.endereco || '').trim();
    return `
    <tr>
      <td class="table-td">${_locEsc(l.nome)}</td>
      <td class="table-td">${end ? _locEsc(end) : '<span class="text-xs" style="color:#b45309">Sem endereço</span>'}</td>
      <td class="table-td">
        <div class="flex gap-2">
          <button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="editarLocal(${l.id})">Editar</button>
          <button class="btn-danger text-xs py-1.5 px-2.5" onclick="excluirLocalLista(${l.id})">Excluir</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function abrirModalLocal() {
  const m = document.getElementById('local-modal'); if (!m) return;
  m.hidden = false;
  setTimeout(() => document.getElementById('local-nome')?.focus(), 30);
}

function fecharModalLocal() {
  const m = document.getElementById('local-modal'); if (m) m.hidden = true;
}

function novoLocal() {
  if (!usuarioPodeEditarTela('gerenciar-locais')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  limparFormLocal();
  abrirModalLocal();
}

function limparFormLocal() {
  document.getElementById('form-local').reset();
  document.getElementById('local-id-edicao').value = '';
  document.getElementById('titulo-form-local').textContent = 'Novo Local';
  fecharModalLocal();
}

function editarLocal(id) {
  if (!usuarioPodeEditarTela('gerenciar-locais')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  const l = cacheLocaisGerenciar.find(x => String(x.id) === String(id));
  if (!l) return;
  document.getElementById('local-id-edicao').value = l.id;
  document.getElementById('local-nome').value = l.nome || '';
  document.getElementById('local-endereco').value = l.endereco || '';
  document.getElementById('titulo-form-local').textContent = 'Editar Local';
  abrirModalLocal();
}

async function salvarLocalForm() {
  if (!usuarioPodeEditarTela('gerenciar-locais')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  const id = document.getElementById('local-id-edicao').value;
  const nome = document.getElementById('local-nome').value.trim();
  const endereco = document.getElementById('local-endereco').value.trim();
  if (!nome) return Components.Toast.error('Informe o nome do local');
  if (cacheLocaisGerenciar.some(l => String(l.id) !== String(id) && String(l.nome || '').trim().toLowerCase() === nome.toLowerCase())) {
    return Components.Toast.error('Já existe um local com esse nome');
  }
  try {
    await salvarLocal(id || null, { nome, endereco });
    Components.Toast.success(id ? 'Local atualizado!' : 'Local cadastrado!');
    limparFormLocal();
    carregarGerenciarLocais();
  } catch (e) {
    Components.Toast.error('Erro: ' + (e.message || e));
  }
}

async function excluirLocalLista(id) {
  if (!usuarioPodeEditarTela('gerenciar-locais')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  const l = cacheLocaisGerenciar.find(x => String(x.id) === String(id));
  if (!l) return;
  if (!confirm(`Excluir o local "${l.nome}"?\n\nAs viagens já criadas continuam com o texto e o botão "Ver mapa" que já tinham.`)) return;
  try {
    await excluirLocal(id);
    Components.Toast.success('Local excluído!');
    carregarGerenciarLocais();
  } catch (e) {
    Components.Toast.error('Erro: ' + (e.message || e));
  }
}

window.carregarGerenciarLocais = carregarGerenciarLocais;
window.aplicarFiltroLocais = aplicarFiltroLocais;
window.limparFiltrosLocais = limparFiltrosLocais;
window.limparFormLocal = limparFormLocal;
window.editarLocal = editarLocal;
window.salvarLocalForm = salvarLocalForm;
window.excluirLocalLista = excluirLocalLista;
window.novoLocal = novoLocal;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharModalLocal(); });
document.addEventListener('click', (e) => { if (e.target && e.target.id === 'local-modal') fecharModalLocal(); });
