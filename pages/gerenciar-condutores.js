// ============================================================
// MARKCARRO - Página: Gerenciar Condutores
// ============================================================

// Cooperativas ativas, pro dropdown do formulário e pra mostrar o nome
// (não só o id) na tabela e na exportação - carregada junto com os
// condutores toda vez que a tela abre.
let cacheCooperativasCondutor = [];
// Etapa 3: veículos cadastrados da secretaria (dropdown Veículo) e designações vigentes
// (condutores de outra secretaria que trabalham aqui por um período).
let cacheVeiculosCondutor = [];
let cacheDesignacoesCondutor = [];

async function carregarGerenciarCondutores() {
  const tbody = document.getElementById('tb-condutores');
  Components.Loading.show(tbody);
  try {
    const [condutores, cooperativas, veiculos, designacoes] = await Promise.all([
      listarCondutores(),
      listarCooperativasAtivas().catch(() => []),
      listarVeiculos().catch(() => []),
      listarDesignacoes().catch(() => [])
    ]);
    cacheCondutores = condutores || [];
    cacheCooperativasCondutor = cooperativas || [];
    const minhaSec = usuarioAtual?.secretaria?.id;
    cacheVeiculosCondutor = (veiculos || []).filter(v => v.ativo && (minhaSec == null || v.secretaria_id === minhaSec));
    cacheDesignacoesCondutor = (designacoes || []).filter(d => !d.cancelada && d.destino_id === minhaSec && d.data_fim >= diaBrasilia(0));
    preencherSelectCooperativas();
    preencherSelectVeiculosCondutor();
    await preencherSelectPerfilAcessoTipo('cond-perfil-acesso', 'condutor');
    preencherFiltrosCondutores();
    aplicarFiltroCondutores();
    renderizarAvisoCnh('aviso-cnh-condutores', cacheCondutores);
    preencherSelectCondutoresKm();
    aplicarModoConsultaTela('gerenciar-condutores', 'form-condutor');
  } catch (e) {
    // Sem isso, um erro aqui deixava a tabela travada no spinner de
    // "Carregando..." pra sempre (nada reescrevia o tbody depois do catch).
    console.error('Erro ao carregar condutores:', e);
    tbody.innerHTML = `<tr><td colspan="13" class="text-center text-red-500 py-8">Erro ao carregar condutores. <button class="btn-outline text-xs py-1.5 px-2.5 ml-2" onclick="carregarGerenciarCondutores()">Tentar de novo</button></td></tr>`;
    Components.Toast.error('Erro ao carregar condutores');
  }
}

function preencherSelectCooperativas() {
  const select = document.getElementById('cond-cooperativa');
  if (!select) return;
  const valorAtual = select.value;
  select.innerHTML = '<option value="">Nenhuma / Selecione...</option>';
  cacheCooperativasCondutor.forEach(c => {
    select.innerHTML += `<option value="${c.id}">${escHtml(c.nome)}</option>`;
  });
  select.value = valorAtual;
}

function preencherSelectVeiculosCondutor() {
  const box = document.getElementById('cond-box-veiculo');
  const sel = document.getElementById('cond-veiculo');
  if (!sel) return;
  const atual = sel.value;
  box?.classList.toggle('hidden', !cacheVeiculosCondutor.length);
  sel.innerHTML = '<option value="">Sem veículo cadastrado</option>' + cacheVeiculosCondutor
    .map(v => `<option value="${v.id}">${String(v.placa).replace(/</g, '&lt;')}${v.modelo ? ' - ' + String(v.modelo).replace(/</g, '&lt;') : ''} (${escHtml(v.tipo)})</option>`).join('');
  sel.value = cacheVeiculosCondutor.some(v => String(v.id) === atual) ? atual : '';
}

// Veículo escolhido: placa, modelo e capacidade vêm dele (e o banco mantém assim).
function aoEscolherVeiculoCondutor() {
  const id = document.getElementById('cond-veiculo')?.value;
  const v = id ? cacheVeiculosCondutor.find(x => String(x.id) === id) : null;
  const campos = ['cond-placa', 'cond-modelo', 'cond-capacidade'].map(i => document.getElementById(i));
  if (v) {
    campos[0].value = v.placa || ''; campos[1].value = v.modelo || ''; campos[2].value = v.capacidade == null ? '' : v.capacidade;
  }
  campos.forEach(c => { if (c) c.readOnly = !!v; });
}
window.aoEscolherVeiculoCondutor = aoEscolherVeiculoCondutor;

function descreverCooperativa(cooperativaId) {
  if (!cooperativaId) return '';
  const c = cacheCooperativasCondutor.find(x => String(x.id) === String(cooperativaId));
  return c ? c.nome : '';
}

function preencherFiltrosCondutores() {
  const selCoop = document.getElementById('filtro-cond-cooperativa');
  const selCat = document.getElementById('filtro-cond-categoria');
  if (!selCoop || !selCat) return;
  const vCoop = selCoop.value, vCat = selCat.value;
  selCoop.innerHTML = '<option value="">Todas as Cooperativas</option><option value="__nenhuma">Sem cooperativa</option>' +
    cacheCooperativasCondutor.map(c => `<option value="${c.id}">${escHtml(c.nome)}</option>`).join('');
  const cats = [...new Set(cacheCondutores.map(c => c.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  selCat.innerHTML = '<option value="">Todas as Categorias</option>' + cats.map(c => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
  selCoop.value = [...selCoop.options].some(o => o.value === vCoop) ? vCoop : '';
  selCat.value = cats.includes(vCat) ? vCat : '';
}

function aplicarFiltroCondutores() {
  const coop = document.getElementById('filtro-cond-cooperativa')?.value || '';
  const cat = document.getElementById('filtro-cond-categoria')?.value || '';
  const filtrados = cacheCondutores.filter(c => {
    if (coop === '__nenhuma' ? c.cooperativa_id : (coop && String(c.cooperativa_id) !== coop)) return false;
    if (cat && c.categoria !== cat) return false;
    return true;
  });
  renderizarTabelaCondutores(filtrados);
}

function limparFiltrosCondutores() {
  const a = document.getElementById('filtro-cond-cooperativa'); if (a) a.value = '';
  const b = document.getElementById('filtro-cond-categoria'); if (b) b.value = '';
  aplicarFiltroCondutores();
}
window.limparFiltrosCondutores = limparFiltrosCondutores;

function renderizarTabelaCondutores(condutores) {
  const tbody = document.getElementById('tb-condutores');
  if (!condutores.length) {
    tbody.innerHTML = '<tr><td colspan="14" class="text-center text-slate-500">Nenhum condutor</td></tr>';
    return;
  }

  const minhaSec = usuarioAtual?.secretaria?.id;
  tbody.innerHTML = condutores.map(c => {
    // Condutor de outra secretaria que trabalha aqui por designação: só leitura.
    const desig = (minhaSec != null && c.secretaria_id !== minhaSec) ? cacheDesignacoesCondutor.find(d => d.condutor_id === c.id) : null;
    const acoes = desig
      ? `<span class="text-xs text-slate-500">Cadastro na secretaria de origem</span>`
      : `<div class="flex gap-2">
          <button class="btn-azul-claro text-xs py-1.5 px-2.5" onclick="editarCondutor('${escHtml(c.email)}')">Editar</button>
          ${(c.situacao_conta && c.situacao_conta !== 'aprovado') ? '<span class="text-xs text-slate-500" title="Aprove em Usuários">Aprovar em Usuários</span>' : `<button class="${c.ativo ? 'btn-danger' : 'btn-success'} text-xs py-1.5 px-2.5" onclick="alternarAtivoCondutor('${escHtml(c.email)}', ${!c.ativo})">${c.ativo ? 'Bloquear' : 'Ativar'}</button>`}
        </div>`;
    const selo = desig ? ` <span class="badge badge-pendente" title="Condutor de ${escHtml(desig.origem_sigla)}, designado para esta secretaria">Designado ${desig.data_inicio > diaBrasilia(0) ? 'a partir de ' + formatarDataBR(desig.data_inicio) + ' até' : 'até'} ${formatarDataBR(desig.data_fim).slice(0, 5)}</span>` : '';
    return `
    <tr>
      <td>${escHtml(c.nome)}${selo}</td>
      <td>${escHtml(c.email)}</td>
      <td>${escHtml(c.telefone || '')}</td>
      <td>${escHtml(c.categoria || '')}</td>
      <td>${escHtml(descreverCooperativa(c.cooperativa_id))}</td>
      <td class="text-xs">${escHtml(nomePerfilAcessoPorId(c.perfil_acesso_id))}</td>
      <td>${escHtml(c.placa || '')}</td>
      <td>${escHtml(c.modelo || '')}</td>
      <td>${c.capacidade || ''}</td>
      <td>${escHtml(c.cnh || '')}</td>
      <td>${formatarDataBR(c.validade_cnh) || ''}</td>
      <td>${typeof _statusConta === 'function' ? _statusConta(c) : (c.ativo ? 'Ativo' : 'Inativo')}</td>
      <td>
        <input type="checkbox" class="w-5 h-5 accent-mc-azul cursor-pointer" ${c.ver_agenda_geral ? 'checked' : ''} ${desig ? 'disabled' : ''} onchange="alternarAgendaGeral('${escHtml(c.email)}', this.checked)" aria-label="Ver Agenda Geral">
      </td>
      <td>${acoes}</td>
    </tr>`;
  }).join('');
}

function preencherSelectCondutoresKm() {
  const select = document.getElementById('km-gestor-condutor');
  if (!select) return;
  select.innerHTML = '<option value="">Selecione...</option>';
  cacheCondutores.forEach(c => {
    select.innerHTML += `<option value="${escHtml(c.email)}">${escHtml(c.nome)} (${c.capacidade || ''})</option>`;
  });
}

function limparFormCondutor() {
  document.getElementById('form-condutor').reset();
  aoEscolherVeiculoCondutor();
  document.getElementById('cond-email-original').value = '';
  document.getElementById('titulo-form-condutor').textContent = 'Novo Condutor';
  document.getElementById('btn-cancelar-edicao-condutor').classList.add('hidden');
}

async function salvarCondutorGestor() {
  if (!usuarioPodeEditarTela('gerenciar-condutores')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');

  const emailOriginal = document.getElementById('cond-email-original').value;
  const dados = {
    nome: document.getElementById('cond-nome').value,
    // PEDIDO DO USUÁRIO ("aba Próximas não carrega nada"): normaliza pra
    // minúsculas aqui na origem - o Supabase Auth já guarda o e-mail de
    // login sempre em minúsculas por conta própria, então se o admin
    // digitar com maiúscula aqui o profiles.email/condutor_ida salvo fica
    // com uma caixa DIFERENTE da que o RLS compara (auth.email()), e a
    // corrida desse condutor simplesmente some das telas dele sem erro
    // nenhum (RLS bloqueia antes de chegar no filtro do JS).
    email: document.getElementById('cond-email').value.trim().toLowerCase(),
    senha: document.getElementById('cond-senha').value,
    telefone: document.getElementById('cond-telefone').value,
    categoria: document.getElementById('cond-categoria').value,
    cooperativaId: document.getElementById('cond-cooperativa').value,
    placa: document.getElementById('cond-placa').value,
    modelo: document.getElementById('cond-modelo').value,
    capacidade: document.getElementById('cond-capacidade').value,
    cnh: document.getElementById('cond-cnh').value,
    validadeCnh: document.getElementById('cond-validade-cnh').value
  };
  
  if (!dados.nome || !dados.email) return Components.Toast.error('Nome e e-mail são obrigatórios');
  if (!emailOriginal && !dados.senha) return Components.Toast.error('Defina uma senha para novo condutor');
  if (dados.senha) { const _eSenha = validarForcaSenha(dados.senha, dados.email); if (_eSenha) return Components.Toast.error(_eSenha); }
  
  try {
    // Atualizar perfil
    const perfil = {
      nome: dados.nome,
      telefone: dados.telefone,
      placa: dados.placa,
      modelo: dados.modelo,
      capacidade: dados.capacidade ? parseInt(dados.capacidade) : null,
      categoria: dados.categoria,
      cooperativa_id: dados.cooperativaId ? parseInt(dados.cooperativaId) : null,
      veiculo_id: document.getElementById('cond-veiculo')?.value ? parseInt(document.getElementById('cond-veiculo').value, 10) : null,
      perfil_acesso_id: document.getElementById('cond-perfil-acesso')?.value || null,
      cnh: dados.cnh,
      validade_cnh: dados.validadeCnh
    };
    
    if (emailOriginal) {
      // Atualizar existente - por e-mail (não temos o UUID em mãos aqui).
      // atualizarPerfilPorEmailComVerificacao (não atualizarPerfilPorEmail
      // puro): mesma correção urgente feita em gerenciar-usuarios.js - o
      // UPDATE puro podia ser silenciosamente bloqueado (RLS/timing) e
      // mesmo assim mostrar sucesso sem ter salvo telefone/placa/CNH etc.
      await atualizarPerfilPorEmailComVerificacao(emailOriginal, perfil);
      if (dados.email !== emailOriginal) {
        // Email mudou - precisa recriar auth user (complexo)
        Components.Toast.warning('Mudança de e-mail não suportada diretamente');
      }
    } else {
      // Novo - cria a conta de autenticação. O gatilho no banco cria a
      // linha em profiles usando só tipo/nome/email (não tem como o
      // gatilho conhecer placa, modelo, categoria, CNH etc.), então
      // completamos o resto do perfil com um UPDATE logo em seguida -
      // antes esses campos preenchidos no formulário eram simplesmente
      // descartados quando o condutor era novo (só funcionavam ao editar
      // um condutor já existente).
      // CORREÇÃO ("não cria usuário mesmo" - 5ª tentativa, abordagem
      // diferente): em vez de esperar o gatilho do banco criar a linha em
      // profiles e completar por e-mail depois (frágil - dependia de
      // timing e do DEFAULT da coluna "ativo"), usa o id do usuário recém
      // criado direto e chama admin_upsert_perfil() (RPC no banco, ver
      // supabase_fix_criar_usuario_rpc.sql), que grava o perfil inteiro
      // numa tacada só, exista ou não a linha do gatilho ainda.
      const { user } = await criarUsuarioComoAdmin(dados.email, dados.senha, { tipo: 'condutor', nome: dados.nome });
      await adminUpsertPerfil(user.id, Object.assign({ tipo: 'condutor', email: dados.email }, perfil));
      if (perfil.perfil_acesso_id) {
        try { await atualizarPerfilPorEmailComVerificacao(dados.email, { perfil_acesso_id: perfil.perfil_acesso_id }); } catch (e) { console.error(e); Components.Toast.warning('Condutor criado, mas o Perfil de acesso não foi gravado. Edite o condutor e salve de novo.'); }
      }
      // CORREÇÃO (6ª tentativa - "continua sem criar usuário"): confirma o
      // e-mail numa chamada separada, depois que a conta e o perfil já
      // existem de verdade - ver comentário completo em api.js
      // (adminConfirmarEmail) e supabase_fix_signup_definitivo.sql. Nunca
      // bloqueia o cadastro: a conta já foi criada acima com sucesso: se
      // "Confirm email" já estiver desligado no projeto Supabase isso é só
      // um no-op, e um erro aqui não desfaz nada do que já foi salvo.
      try { await adminConfirmarEmail(user.id); } catch (e) { console.error('Erro ao confirmar e-mail (não bloqueia o cadastro):', e); }
      // admin_upsert_perfil não conhece o veículo cadastrado - liga em seguida (o banco copia placa/modelo/capacidade dele).
      if (perfil.veiculo_id) {
        try { await atualizarPerfilPorEmailComVerificacao(dados.email, { veiculo_id: perfil.veiculo_id }); } catch (e) { console.error(e); Components.Toast.warning('Condutor criado, mas o veículo não foi ligado. Edite o condutor e escolha o veículo de novo.'); }
      }
    }
    
    Components.Toast.success(emailOriginal ? 'Condutor atualizado!' : 'Condutor cadastrado!');
    limparFormCondutor();
    carregarGerenciarCondutores();
  } catch (e) {
    // CORREÇÃO (bug "não salva novo condutor/solicitante", 4ª tentativa):
    // registra a mensagem REAL do Supabase no console - ver
    // supabase_fix_criacao_usuarios_admin.sql para a correção do gatilho
    // handle_new_user() (duas migrações antigas se sobrescrevendo, uma
    // delas tentando um UPDATE arriscado em auth.users de dentro do
    // próprio gatilho de criação).
    console.error('Erro ao salvar condutor (Gerenciar Condutores):', e);
    Components.Toast.error('Erro: ' + e.message);
  }
}

function editarCondutor(email) {
  if (!usuarioPodeEditarTela('gerenciar-condutores')) { Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.'); return; }
  const c = cacheCondutores.find(x => x.email === email);
  if (!c) return;
  
  document.getElementById('cond-email-original').value = c.email;
  document.getElementById('cond-nome').value = c.nome;
  document.getElementById('cond-email').value = c.email;
  document.getElementById('cond-senha').value = '';
  document.getElementById('cond-telefone').value = c.telefone || '';
  document.getElementById('cond-categoria').value = c.categoria || 'Motorista';
  document.getElementById('cond-cooperativa').value = c.cooperativa_id || '';
  const selPerfilCond = document.getElementById('cond-perfil-acesso');
  if (selPerfilCond) selPerfilCond.value = c.perfil_acesso_id || '';
  document.getElementById('cond-placa').value = c.placa || '';
  document.getElementById('cond-modelo').value = c.modelo || '';
  document.getElementById('cond-capacidade').value = c.capacidade || '';
  const selVeic = document.getElementById('cond-veiculo');
  if (selVeic) { selVeic.value = c.veiculo_id ? String(c.veiculo_id) : ''; if (selVeic.value !== (c.veiculo_id ? String(c.veiculo_id) : '')) selVeic.value = ''; }
  aoEscolherVeiculoCondutor();
  document.getElementById('cond-cnh').value = c.cnh || '';
  document.getElementById('cond-validade-cnh').value = c.validade_cnh || '';
  
  document.getElementById('titulo-form-condutor').textContent = 'Editar Condutor';
  document.getElementById('btn-cancelar-edicao-condutor').classList.remove('hidden');
}

async function alternarAgendaGeral(email, permitir) {
  if (!usuarioPodeEditarTela('gerenciar-condutores')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  try {
    await atualizarPerfilPorEmail(email, { ver_agenda_geral: permitir });
    Components.Toast.success(permitir ? 'Agenda Geral liberada!' : 'Agenda Geral bloqueada!');
  } catch (e) {
    Components.Toast.error('Erro ao alterar');
  }
}

async function alternarAtivoCondutor(email, ativar) {
  if (!usuarioPodeEditarTela('gerenciar-condutores')) return Components.Toast.error('Seu perfil de acesso só permite consulta nesta tela.');
  try {
    await atualizarPerfilPorEmail(email, { ativo: ativar });
    Components.Toast.success(ativar ? 'Acesso liberado!' : 'Acesso bloqueado!');
    carregarGerenciarCondutores();
  } catch (e) {
    Components.Toast.error('Erro ao alterar');
  }
}

function exportarCondutoresXlsxUI() {
  if (typeof XLSX === 'undefined') return Components.Toast.error('Biblioteca de exportação não carregada');
  if (!cacheCondutores.length) return Components.Toast.warning('Não há condutores para exportar');

  const linhas = cacheCondutores.map(c => ({
    'Nome': c.nome,
    'E-mail': c.email,
    'Telefone': c.telefone || '',
    'Categoria': c.categoria || '',
    'Cooperativa': descreverCooperativa(c.cooperativa_id),
    'Placa': c.placa || '',
    'Modelo': c.modelo || '',
    'Capacidade': c.capacidade || '',
    'CNH': c.cnh || '',
    'Validade CNH': formatarDataBR(c.validade_cnh) || '',
    'Status': c.ativo ? 'Ativo' : 'Inativo'
  }));

  const planilha = XLSX.utils.json_to_sheet(linhas);
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, planilha, 'Condutores');
  XLSX.writeFile(livro, 'MarkCarro_Condutores.xlsx');
}

// Expor globalmente
window.carregarGerenciarCondutores = carregarGerenciarCondutores;
window.exportarCondutoresXlsxUI = exportarCondutoresXlsxUI;
window.salvarCondutorGestor = salvarCondutorGestor;
window.limparFormCondutor = limparFormCondutor;
window.editarCondutor = editarCondutor;
window.alternarAgendaGeral = alternarAgendaGeral;
window.alternarAtivoCondutor = alternarAtivoCondutor;

window.aplicarFiltroCondutores = aplicarFiltroCondutores;
