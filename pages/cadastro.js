// ============================================================
// MARKCARRO - Página: Cadastro
// ============================================================

function alternarCamposPerfil() {
  const tipo = document.getElementById('cad-tipo-perfil').value;
  const blocoSolicitante = document.getElementById('bloco-solicitante');
  const blocoCondutor = document.getElementById('bloco-condutor');
  
  if (tipo === 'solicitante') {
    blocoSolicitante.classList.remove('hidden');
    blocoCondutor.classList.add('hidden');
  } else {
    blocoSolicitante.classList.add('hidden');
    blocoCondutor.classList.remove('hidden');
  }
}

// Etapa 4: a pessoa escolhe a secretaria primeiro; Unidade e Setor listam só os dela.
async function carregarSecretariasCadastro() {
  const sel = document.getElementById('cad-secretaria');
  if (!sel) return;
  try {
    const lista = await listarSecretariasPublicas();
    sel.innerHTML = '<option value="">Selecione a secretaria...</option>' +
      lista.map(s => `<option value="${escHtml(s.id)}">${s.sigla ? escHtml(s.sigla) + ' - ' : ''}${escHtml(s.nome)}</option>`).join('');
    if (lista.length === 1) { sel.value = String(lista[0].id); carregarUnidadesCadastro(); }
  } catch (e) {
    console.error('Erro ao carregar secretarias:', e);
    sel.innerHTML = '<option value="">Erro ao carregar - tente de novo</option>';
  }
}

async function carregarUnidadesCadastro() {
  const sec = document.getElementById('cad-secretaria').value;
  const selUn = document.getElementById('cad-unidade');
  document.getElementById('cad-setor').innerHTML = '<option value="">Selecione a unidade primeiro</option>';
  if (!sec) { selUn.innerHTML = '<option value="">Selecione a secretaria primeiro</option>'; return; }
  try {
    const unidades = await listarUnidadesDaSecretaria(sec);
    selUn.innerHTML = '<option value="">Selecione a Unidade...</option>' +
      unidades.map(u => `<option value="${escHtml(u)}">${escHtml(u)}</option>`).join('') + '<option value="Outro">Outra Unidade</option>';
  } catch (e) {
    console.error('Erro ao carregar unidades:', e);
    selUn.innerHTML = '<option value="">Erro ao carregar</option>';
  }
}

async function carregarSetoresCadastro() {
  const unidade = document.getElementById('cad-unidade').value;
  const selSetor = document.getElementById('cad-setor');
  
  if (!unidade) {
    selSetor.innerHTML = '<option value="">Selecione a unidade primeiro</option>';
    return;
  }
  
  try {
    const dados = await listarSetoresPorUnidade(unidade, document.getElementById('cad-secretaria').value);
    selSetor.innerHTML = '<option value="">Selecione o Setor...</option>';
    (dados || []).forEach(s => {
      selSetor.innerHTML += `<option value="${escHtml(s.setor)}">${escHtml(s.setor)}</option>`;
    });
    selSetor.innerHTML += '<option value="Outro">Outro Setor</option>';
  } catch (e) {
    console.error('Erro ao carregar setores:', e);
    selSetor.innerHTML = '<option value="">Erro ao carregar</option>';
  }
}

async function salvarCadastro() {
  const tipo = document.getElementById('cad-tipo-perfil').value;
  const nome = document.getElementById('cad-nome').value;
  const email = document.getElementById('cad-email').value.trim().toLowerCase();
  const senha = document.getElementById('cad-senha').value;
  const telefone = document.getElementById('cad-telefone').value;
  const secretariaId = document.getElementById('cad-secretaria').value;

  if (!secretariaId) {
    Components.Toast.error('Escolha a secretaria');
    return;
  }

  if (!nome || !email || !senha || !telefone) {
    Components.Toast.error('Preencha todos os campos obrigatórios');
    return;
  }
  
  if (!document.getElementById('cad-privacidade')?.checked) {
    Components.Toast.error('Marque a caixa "Li a Política de Privacidade" para continuar');
    return;
  }

  const erroSenha = validarForcaSenha(senha, email);
  if (erroSenha) {
    Components.Toast.error(erroSenha);
    return;
  }
  
  const metaDados = {
    tipo,
    nome,
    telefone,
    secretaria_id: Number(secretariaId)
  };
  // versão da política que a pessoa leu: o primeiro acesso grava a ciência no perfil (privacidade.js)
  try { const infoPriv = await privInfo(); metaDados.privacidade_versao = Number(infoPriv.versao_politica) || 1; } catch (e) { /* sem versão: o primeiro acesso pede a ciência */ }
  
  if (tipo === 'solicitante') {
    metaDados.unidade = document.getElementById('cad-unidade').value;
    metaDados.setor = document.getElementById('cad-setor').value;
    if (!metaDados.unidade || !metaDados.setor) {
      Components.Toast.error('Selecione Unidade e Setor');
      return;
    }
  } else {
    metaDados.placa = document.getElementById('cad-placa').value;
    metaDados.modelo = document.getElementById('cad-modelo').value;
    metaDados.capacidade = document.getElementById('cad-capacidade').value;
    metaDados.categoria = document.getElementById('cad-categoria').value;
    metaDados.cnh = document.getElementById('cad-cnh').value;
    metaDados.validade_cnh = document.getElementById('cad-validade-cnh').value;
  }
  
  const btn = document.querySelector('#form-cadastro button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'Cadastrando...';
  
  try {
    const resultado = await supabaseCadastro(email, senha, metaDados);
    
    if (resultado && resultado.user) {
      // CORREÇÃO ("não cria solicitante"): completarCadastroProprio() (RPC
      // completar_cadastro_proprio, SECURITY DEFINER) no lugar de
      // atualizarPerfil() (UPDATE direto) - o UPDATE direto rodava sem
      // sessão nenhuma quando o projeto exige confirmação de e-mail
      // (signUp() não devolve sessão até confirmar), e a política de RLS
      // sempre bloqueava silenciosamente, sem erro nenhum: a conta de
      // login era criada, mas telefone/Unidade/Setor nunca eram salvos.
      const dadosPerfil = {
        telefone,
        unidade: metaDados.unidade || null,
        setor: metaDados.setor || null,
        placa: metaDados.placa || null,
        modelo: metaDados.modelo || null,
        capacidade: metaDados.capacidade || null,
        categoria: metaDados.categoria || null,
        cnh: metaDados.cnh || null,
        validade_cnh: metaDados.validade_cnh || null
      };

      // CORREÇÃO ("página de cadastro permanece aberta"): a conta de login
      // (signUp) já foi criada com sucesso neste ponto - é o que importa pro
      // usuário. Completar telefone/Unidade/Setor é um passo A MAIS; se essa
      // chamada falhar (ex.: RPC indisponível, instabilidade), antes isso
      // disparava o catch logo abaixo e cancelava o aviso de sucesso E o
      // fechamento da tela, deixando tudo preso ali sem explicação nenhuma
      // (a conta existia, mas parecia que "não tinha feito nada"). Agora
      // esse passo é isolado no seu próprio try/catch: se der erro, só fica
      // registrado no console - o aviso de "conta criada" e o fechamento da
      // tela sempre acontecem, porque a conta, de fato, foi criada.
      try {
        await completarCadastroProprio(resultado.user.id, dadosPerfil);
        Components.Toast.success('Cadastro enviado! Confirme seu e-mail e aguarde a aprovação do administrador da secretaria.', 9000);
      } catch (erroPerfil) {
        // CORREÇÃO URGENTE ("não está salvando telefone/setor"): antes esse
        // erro só ia pro console - o usuário via "Conta criada!" normal e
        // não tinha como saber que telefone/Unidade/Setor não foram
        // salvos. Agora avisa claramente (sem bloquear a conta, que já foi
        // criada de verdade).
        console.error('Conta criada, mas falhou ao completar telefone/Unidade/Setor:', erroPerfil);
        Components.Toast.warning('Conta criada, mas telefone/Unidade/Setor não foram salvos. Avise o administrador para completar seu cadastro.');
      }

      enviarEmailCadastro('novo', { email });   // avisa os Admins da secretaria (não bloqueia nada)
      document.getElementById('form-cadastro').reset();
      alternarCamposPerfil();
      voltarLogin();
    }
  } catch (erro) {
    console.error('Erro no cadastro:', erro);
    Components.Toast.error('Erro ao cadastrar: ' + (erro.message || 'Tente novamente.'));
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar Cadastro';
  }
}

function voltarLogin() {
  document.getElementById('tela-cadastro').classList.add('hidden');
  document.getElementById('tela-login').classList.remove('hidden');
  document.getElementById('form-cadastro').reset();
  alternarCamposPerfil();
  carregarUnidadesCadastro();
}

// O link "Criar conta" na tela de login chamava alternarTelas(), uma função
// que nunca existiu no app novo (era um nome do rascunho original) - o link
// não fazia nada. Adicionado o equivalente de ida (voltarLogin já cobria a
// volta).
function abrirCadastro() {
  document.getElementById('tela-login').classList.add('hidden');
  document.getElementById('tela-cadastro').classList.remove('hidden');
  carregarSecretariasCadastro();
}

// Expor globalmente
window.alternarCamposPerfil = alternarCamposPerfil;
window.carregarSetoresCadastro = carregarSetoresCadastro;
window.carregarUnidadesCadastro = carregarUnidadesCadastro;
window.carregarSecretariasCadastro = carregarSecretariasCadastro;
window.salvarCadastro = salvarCadastro;
window.voltarLogin = voltarLogin;
window.abrirCadastro = abrirCadastro;