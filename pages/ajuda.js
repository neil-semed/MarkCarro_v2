// ============================================================
// MARKCARRO - Ajuda e tutoriais (Etapa 7)
// ============================================================
// Guias passo a passo por perfil (Solicitante, Condutor, Admin), abertos pelo
// botão "?" do topo (e por "Como usar" na tela de login). Os textos padrão
// vêm DENTRO do app (AJUDA_PADRAO) e sempre funcionam, mesmo sem rede.
// A tabela ajuda_guias (sql/07) guarda só o que for editado:
//   - secretaria_id nulo  = padrão de todas as secretarias (só o superadmin edita);
//   - secretaria_id da pessoa = texto da própria secretaria (o Admin edita).
// Vale o mais específico: secretaria > padrão de todas > texto do app.
// "Restaurar texto padrão" = apagar a linha editada (volta ao nível de baixo).
// ============================================================

const AJUDA_PADRAO = [
  // ---------- Solicitante ----------
  { chave: 'sol-primeiros', perfil: 'solicitante', ordem: 10, titulo: 'Primeiros passos',
    passos: ['Entre com seu e-mail e senha. Se ainda não tem conta, toque em **Criar conta** e escolha a sua secretaria.',
      'Depois do cadastro, aguarde a aprovação do Admin da sua secretaria. Você recebe um aviso por e-mail com a decisão.',
      'Com a conta aprovada, o **Dashboard** mostra o resumo das suas solicitações.',
      'Toque no **?** no topo sempre que precisar desta ajuda.'],
    dica: 'Quer só treinar? Na tela de login, use o Modo treinamento: os dados são fictícios e nada é gravado.' },
  { chave: 'sol-nova', perfil: 'solicitante', ordem: 20, titulo: 'Fazer uma solicitação',
    passos: ['Toque em **Nova Solicitação**.',
      'Escolha o **Tipo** (Motorista ou Motoboy), a data da viagem, a hora de saída e a hora de retorno.',
      'Informe o número de passageiros, a origem, o destino e a justificativa.',
      'Se a viagem se repete, marque os dias da semana em **Repetir** e informe a data final.',
      'Confira os dados e envie. A solicitação entra como **Pendente**.'],
    dica: 'Peça com antecedência: quanto mais cedo, maior a chance de confirmação.' },
  { chave: 'sol-acompanhar', perfil: 'solicitante', ordem: 30, titulo: 'Acompanhar minhas solicitações',
    passos: ['Abra **Minhas Solicitações**.',
      'Veja o status de cada pedido: Pendente, Em Análise, Confirmada, Ocupado (sem veículo disponível), Cancelada ou Desprezado.',
      'Pedidos confirmados mostram os detalhes da viagem no próprio cartão.',
      'A cada mudança você recebe um aviso na aba **Alertas**.'] },
  { chave: 'sol-cancelar', perfil: 'solicitante', ordem: 40, titulo: 'Cancelar ou editar um pedido',
    passos: ['Em **Minhas Solicitações**, toque em **Cancelar** no pedido. O cancelamento é permitido até 30 minutos antes da saída.',
      'Para **Editar**, o pedido precisa estar a mais de 12 horas da saída e ainda não ter condutor atribuído.',
      'Quando o botão de editar não aparece, o sistema informa o motivo. Nesse caso, peça a alteração à sua secretaria.'] },
  { chave: 'sol-dia', perfil: 'solicitante', ordem: 50, titulo: 'Viagens do dia',
    passos: ['Abra **Viagens do Dia** para ver as viagens de hoje da sua secretaria.',
      'Cada cartão mostra horários de saída e retorno, origem, destino, solicitante e motorista escalado.',
      'A cor do cartão segue o status da viagem.'] },
  { chave: 'sol-senha', perfil: 'solicitante', ordem: 60, titulo: 'Alterar senha e sair',
    passos: ['Toque no ícone da pessoa, no topo.',
      'Escolha **Alterar Senha**, informe a senha atual e a nova (mínimo de 6 caracteres).',
      'Para sair do aplicativo, toque em **Sair** no mesmo menu.'],
    dica: 'Se esquecer a senha, procure o Admin da sua secretaria.' },

  // ---------- Condutor ----------
  { chave: 'con-primeiros', perfil: 'condutor', ordem: 10, titulo: 'Primeiros passos',
    passos: ['Entre com seu e-mail e senha. A conta precisa estar aprovada pelo Admin da sua secretaria.',
      'A barra de baixo tem **Dashboards**, **Hoje**, **Próximas**, **Agenda**, **Km** e **Alertas**.',
      'Toque no **?** no topo sempre que precisar desta ajuda.'],
    dica: 'Quer só treinar? Na tela de login, use o Modo treinamento (Motorista): os dados são fictícios.' },
  { chave: 'con-hoje', perfil: 'condutor', ordem: 20, titulo: 'Viagens de hoje',
    passos: ['Toque em **Hoje**.',
      'Veja as corridas do dia atribuídas a você, com horário, origem, destino e passageiros.',
      'Corridas de ida e de volta aparecem juntas no mesmo cartão.'] },
  { chave: 'con-proximas', perfil: 'condutor', ordem: 30, titulo: 'Próximas agendas',
    passos: ['Toque em **Próximas** para ver as viagens dos próximos dias que estão com você.',
      'Toque em um cartão para ver os detalhes da viagem.'] },
  { chave: 'con-km', perfil: 'condutor', ordem: 40, titulo: 'Registrar KM',
    passos: ['Toque em **Km** na barra de baixo.',
      'Antes de sair, informe o KM inicial e toque em **Salvar KM Inicial**.',
      'Ao terminar o dia, informe o KM final e toque em **Salvar KM Final**.',
      'Se errar o KM final, use **Registrar KM Final (correção)**.',
      'O histórico dos seus registros aparece na mesma tela.'],
    dica: 'O registro é por dia: faça o KM inicial antes de ligar o veículo.' },
  { chave: 'con-pane', perfil: 'condutor', ordem: 50, titulo: 'Avisar pane mecânica',
    passos: ['Toque no botão laranja de pane, no topo da tela.',
      'Confirme o aviso. Os solicitantes das corridas de hoje ainda não realizadas serão avisados.'],
    dica: 'Use só quando o veículo realmente não puder fazer as corridas do dia.' },
  { chave: 'con-alertas', perfil: 'condutor', ordem: 60, titulo: 'Alertas, senha e sair',
    passos: ['Toque em **Alertas** para ver os avisos: novas viagens, mudanças e cancelamentos.',
      'Para trocar a senha, toque no ícone da pessoa no topo e escolha **Alterar Senha**.',
      'Para sair, toque em **Sair** no mesmo menu.'] },

  // ---------- Admin ----------
  { chave: 'adm-primeiros', perfil: 'admin', ordem: 10, titulo: 'Primeiros passos',
    passos: ['As telas ficam nas pílulas do topo. O nome da secretaria em que você trabalha aparece ao lado de MarkCarro.',
      'O **Dashboard** mostra o resumo das viagens e a tabela de solicitações.',
      'Você enxerga e altera somente os dados da sua secretaria.',
      'Toque no **?** no topo sempre que precisar desta ajuda.'] },
  { chave: 'adm-contas', perfil: 'admin', ordem: 20, titulo: 'Aprovar contas novas',
    passos: ['Abra **Usuários**. O número vermelho na pílula indica cadastros esperando.',
      'No painel de cadastros pendentes, toque em **Aprovar** ou **Recusar**.',
      'Uma conta recusada pode ser reaberta com **Reabrir**.',
      'A pessoa recebe um e-mail com a decisão.'],
    dica: 'Contas criadas por você, em Usuários, já nascem aprovadas.' },
  { chave: 'adm-solicitacoes', perfil: 'admin', ordem: 30, titulo: 'Gerenciar solicitações',
    passos: ['Abra **Gerenciar Solicitações**.',
      'Use os filtros para achar o pedido e altere condutor, horários e demais dados na própria linha.',
      'Use **Confirmar**, **Cancelar** ou **Ocupado** (sem veículo disponível) para decidir o pedido.',
      'O solicitante é avisado a cada decisão.'] },
  { chave: 'adm-agenda', perfil: 'admin', ordem: 40, titulo: 'Agenda de corridas',
    passos: ['Abra **Agenda de Corridas** e escolha a data.',
      'Filtre por status e exporte em Excel ou PDF.',
      'Se a sua secretaria usa a **Agenda Combinada**, ela reúne as corridas de todas as secretarias que compartilham a frota.'] },
  { chave: 'adm-cadastros', perfil: 'admin', ordem: 50, titulo: 'Cadastros: condutores, frota e locais',
    passos: ['Em **Condutores**, cadastre e edite motoristas e motoboys (cooperativa, veículo, CNH).',
      'No menu **Cadastros**, mantenha Unidades, Locais, Cooperativas, Veículos e Frota.',
      'Os locais cadastrados aparecem para os solicitantes e abrem o mapa quando têm endereço.'] },
  { chave: 'adm-km', perfil: 'admin', ordem: 60, titulo: 'Gerenciar KM',
    passos: ['Abra **Gerenciar Km** para ver os registros dos condutores.',
      'Filtre por condutor e período, ajuste um registro quando necessário e exporte os dados.'] },
  { chave: 'adm-relatorios', perfil: 'admin', ordem: 70, titulo: 'Relatórios',
    passos: ['Abra **Relatórios**. A primeira aba, **Painel analítico**, mostra indicadores e gráficos do período.',
      'Troque o período e a unidade e compare com o período anterior.',
      'A aba **Comparar secretarias** aparece quando o superadmin libera outras secretarias para você. Ela mostra só totais.',
      'Use **Exportar PDF** ou **Exportar Excel** em qualquer aba.'] },
  { chave: 'adm-secretarias', perfil: 'admin', ordem: 80, titulo: 'Secretarias (superadmin)',
    passos: ['Só o superadmin vê a pílula **Secretarias**.',
      'Nela ele cria secretarias, define os dados de contato, a frota e quais secretarias podem comparar números nos relatórios.',
      'Para trabalhar dentro de outra secretaria, ele a escolhe no topo.'] },
  { chave: 'adm-ajuda', perfil: 'admin', ordem: 90, titulo: 'Editar esta Ajuda',
    passos: ['Abra o **?** e toque em **Editar guias**.',
      'Altere título, passos (um por linha) e dica. Use **negrito** entre asteriscos duplos.',
      'Você também pode ocultar, mudar a ordem e criar guias novos.',
      '**Restaurar texto padrão** devolve o texto original do aplicativo.'],
    dica: 'As mudanças valem só para a sua secretaria.' }
];

const _AJUDA_PERFIS = { solicitante: 'Solicitante', condutor: 'Condutor', admin: 'Admin' };
let _ajuda = { cont: null, guias: [], sel: null, busca: '', publico: false };
let _ajudaEd = { escopo: 'secretaria', linhas: [], aberto: null, novo: null };
let _ajudaLinhas = [];
let _ajudaAba = 'ver';

// ---------- utilidades ----------
function _ajEsc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function _ajFmt(v) { return _ajEsc(v).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }
function _ajNorm(v) { return String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
function _ajPerfilUsuario() {
  const t = String(usuarioAtual?.tipo || '').toLowerCase();
  return t === 'condutor' ? 'condutor' : (t === 'admin' ? 'admin' : 'solicitante');
}
function _ajEhAdmin() { return String(usuarioAtual?.tipo || '').toLowerCase() === 'admin' && !window.MODO_TREINAMENTO; }
function _ajPassosTexto(g) { return Array.isArray(g.passos) ? g.passos.join('\n') : String(g.passos || ''); }
function _ajPassosLista(g) { return _ajPassosTexto(g).split('\n').map(s => s.trim()).filter(Boolean); }

// Junta texto do app + padrão de todas + secretaria (vale o mais específico).
function ajudaResolverGuias(linhas, opcoes) {
  const incluirSec = !opcoes || opcoes.incluirSecretaria !== false;
  const mapa = new Map();
  AJUDA_PADRAO.forEach(g => mapa.set(g.chave, { chave: g.chave, perfil: g.perfil, titulo: g.titulo, passos: g.passos.join('\n'), dica: g.dica || '', ordem: g.ordem, visivel: true, origem: 'app', doApp: true }));
  const aplicar = (l, origem) => {
    const antigo = mapa.get(l.chave);
    mapa.set(l.chave, { chave: l.chave, perfil: l.perfil, titulo: l.titulo, passos: l.passos || '', dica: l.dica || '', ordem: l.ordem, visivel: l.visivel !== false, origem, doApp: !!(antigo && antigo.doApp), id: l.id });
  };
  (linhas || []).filter(l => l.secretaria_id == null).forEach(l => aplicar(l, 'padrao'));
  if (incluirSec) (linhas || []).filter(l => l.secretaria_id != null).forEach(l => aplicar(l, 'secretaria'));
  return [...mapa.values()].sort((a, b) => (a.ordem - b.ordem) || a.titulo.localeCompare(b.titulo));
}

async function _ajudaBuscarLinhas() {
  try {
    const { data, error } = await _sb.from('ajuda_guias').select('*');
    if (error) throw error;
    return data || [];
  } catch (e) { console.warn('[ajuda] usando só os guias do aplicativo:', e?.message || e); return []; }
}

// ---------- abrir ----------
function abrirAjuda() {
  esconderTodasTelas();
  document.getElementById('tela-ajuda').classList.remove('hidden');
  marcarAbaAtiva('ajuda');
  carregarAjuda();
}

async function carregarAjuda() {
  _ajudaLinhas = await _ajudaBuscarLinhas();
  const abas = document.getElementById('ajuda-abas');
  if (abas) abas.classList.toggle('hidden', !_ajEhAdmin());
  if (!_ajEhAdmin()) _ajudaAba = 'ver';
  ajudaAba(_ajudaAba);
}

function ajudaAba(qual) {
  _ajudaAba = qual === 'editar' && _ajEhAdmin() ? 'editar' : 'ver';
  document.querySelectorAll('#ajuda-abas [data-aj]').forEach(b => b.classList.toggle('ativa', b.dataset.aj === _ajudaAba));
  const cont = document.getElementById('ajuda-conteudo');
  if (_ajudaAba === 'ver') {
    const perfil = _ajPerfilUsuario();
    const guias = ajudaResolverGuias(_ajudaLinhas).filter(g => g.perfil === perfil && g.visivel);
    _ajudaRenderLeitura(cont, guias, { praticar: perfil !== 'admin' && !window.MODO_TREINAMENTO, perfilRotulo: _AJUDA_PERFIS[perfil] });
  } else {
    _ajudaRenderEditor(cont);
  }
}

// Tela de login: "Como usar" (só guias de Solicitante, sem dados de nenhuma secretaria)
// Link da apresentação "Instalar no iPhone": leva o nome da secretaria para a cena final.
function _ajudaLinkIphone() {
  const base = 'https://neil-semed.github.io/MarkCarro_v2/apresentacoes/Instalacao_iPhone.html';
  const n = String((typeof usuarioAtual !== 'undefined' && usuarioAtual && usuarioAtual.secretaria && usuarioAtual.secretaria.nome) || document.getElementById('header-subtitle')?.textContent || '').trim();
  return n ? base + '?sec=' + encodeURIComponent(n) : base;
}

async function abrirAjudaPublica() {
  const ov = document.getElementById('ajuda-publica');
  if (!ov) return;
  ov.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  const cont = document.getElementById('ajuda-publica-conteudo');
  cont.innerHTML = '<p class="aj-nota">Carregando…</p>';
  let linhas = [];
  try {
    const { data, error } = await _sb.rpc('ajuda_guias_publicas');
    if (error) throw error;
    linhas = (data || []).map(l => ({ ...l, secretaria_id: null }));
  } catch (e) { console.warn('[ajuda] guias públicos indisponíveis, usando os do aplicativo'); }
  const guias = ajudaResolverGuias(linhas, { incluirSecretaria: false }).filter(g => g.perfil === 'solicitante' && g.visivel);
  _ajudaRenderLeitura(cont, guias, { praticar: true, perfilRotulo: 'Solicitante', publico: true });
}
function fecharAjudaPublica() {
  document.getElementById('ajuda-publica')?.classList.add('hidden');
  document.body.style.overflow = '';
}

// ---------- leitura ----------
function _ajudaRenderLeitura(cont, guias, opc) {
  _ajuda = { cont, guias, sel: guias[0] ? guias[0].chave : null, busca: '', publico: !!opc.publico, praticar: !!opc.praticar, rotulo: opc.perfilRotulo };
  cont.innerHTML = `
    <label class="aj-lab" for="aj-busca">Buscar na ajuda</label>
    <input id="aj-busca" class="aj-busca" type="search" placeholder="Ex.: cancelar, KM, senha" autocomplete="off" oninput="ajudaBuscar(this.value)">
    <div class="aj-grid">
      <div id="aj-lista" class="aj-lista" role="group" aria-label="Guias"></div>
      <div class="aj-dir"><div id="aj-card"></div>
        ${opc.praticar ? '<button type="button" class="aj-btn aj-pri aj-praticar" onclick="ajudaPraticar()">Praticar no Modo treinamento</button><p class="aj-nota" style="margin:8px 0 0">Usa dados fictícios e nada é gravado. Ao concluir, o aplicativo recarrega.</p>' : ''}</div>
    </div>
    <p class="aj-nota" style="margin:16px 0 0;display:flex;flex-wrap:wrap;gap:4px 20px"><a href="https://neil-semed.github.io/MarkCarro_v2/apresentacoes/Instalacao_Android.html" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;min-height:44px;color:#0B4F9C;font-weight:600;text-decoration:underline">Instalar no Android (apresentação narrada)</a><a href="${_ajudaLinkIphone()}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;min-height:44px;color:#0B4F9C;font-weight:600;text-decoration:underline">Instalar no iPhone (apresentação narrada)</a></p>`;
  _ajudaAtualizarLeitura();
}
function ajudaBuscar(v) { _ajuda.busca = v || ''; _ajudaAtualizarLeitura(); }
function ajudaSelecionar(chave) { _ajuda.sel = chave; _ajudaAtualizarLeitura(); }

function _ajudaFiltrados() {
  const q = _ajNorm(_ajuda.busca).trim();
  if (!q) return _ajuda.guias;
  return _ajuda.guias.filter(g => _ajNorm(g.titulo + ' ' + g.passos + ' ' + g.dica).includes(q));
}
function _ajudaAtualizarLeitura() {
  const lista = document.getElementById('aj-lista'), card = document.getElementById('aj-card');
  if (!lista || !card) return;
  const vis = _ajudaFiltrados();
  if (!vis.some(g => g.chave === _ajuda.sel)) _ajuda.sel = vis[0] ? vis[0].chave : null;
  lista.innerHTML = vis.map(g => `<button type="button" class="aj-chip ${g.chave === _ajuda.sel ? 'on' : ''}" aria-pressed="${g.chave === _ajuda.sel}" onclick="ajudaSelecionar('${_ajEsc(g.chave)}')">${_ajEsc(g.titulo)}</button>`).join('');
  const g = vis.find(x => x.chave === _ajuda.sel);
  if (!g) {
    card.innerHTML = _ajuda.busca
      ? `<div class="aj-card"><p class="aj-nota">Nenhum guia encontrado para “${_ajEsc(_ajuda.busca)}”. Apague a busca para ver todos.</p></div>`
      : '<div class="aj-card"><p class="aj-nota">Ainda não há guias para o seu perfil.</p></div>';
    return;
  }
  const passos = _ajPassosLista(g);
  card.innerHTML = `<article class="aj-card"><h3 class="aj-tit">${_ajEsc(g.titulo)}</h3><span class="aj-tag">${_ajEsc(_AJUDA_PERFIS[g.perfil] || '')}</span>
    ${passos.length ? `<ol class="aj-passos">${passos.map(p => `<li>${_ajFmt(p)}</li>`).join('')}</ol>` : ''}
    ${g.dica ? `<div class="aj-dica"><b>Dica:</b> ${_ajFmt(g.dica)}</div>` : ''}</article>`;
}

function ajudaPraticar() {
  const perfil = _ajuda.publico ? 'solicitante' : _ajPerfilUsuario();
  if (perfil === 'admin') return;
  if (typeof iniciarTreinamento !== 'function') { Components.Toast.error('O Modo treinamento não está disponível nesta versão. Atualize o aplicativo.'); return; }
  fecharAjudaPublica();
  Promise.resolve().then(() => iniciarTreinamento(perfil)).then(() => {
    if (!window.MODO_TREINAMENTO) Components.Toast.error('Não foi possível abrir o Modo treinamento. Tente de novo.');
  }).catch(e => {
    console.error('[ajuda] treinamento:', e);
    Components.Toast.error('Não foi possível abrir o Modo treinamento: ' + (e && e.message ? e.message : 'erro desconhecido'));
  });
}

// ---------- editor (Admin) ----------
function _ajudaRenderEditor(cont) {
  const sup = !!usuarioAtual?.superadmin;
  cont.innerHTML = `
    <p class="aj-nota">Edite título, passos (um por linha) e dica. Use **negrito** com asteriscos duplos. ${sup ? '' : 'As mudanças valem só para a sua secretaria.'}</p>
    ${sup ? `<div class="aj-linha"><label class="aj-lab" for="aj-escopo">Editando</label>
      <select id="aj-escopo" class="aj-sel" onchange="ajudaTrocarEscopo(this.value)"><option value="secretaria">Esta secretaria</option><option value="padrao">Padrão de todas as secretarias</option></select></div>` : ''}
    <div class="aj-linha"><button type="button" class="aj-btn aj-pri" onclick="ajudaNovoGuia()">Novo guia</button></div>
    <div id="aj-editor-lista"></div>`;
  const esc = document.getElementById('aj-escopo'); if (esc) esc.value = _ajudaEd.escopo;
  _ajudaAtualizarEditor();
}
function ajudaTrocarEscopo(v) { _ajudaEd.escopo = v === 'padrao' ? 'padrao' : 'secretaria'; _ajudaEd.aberto = null; _ajudaEd.novo = null; _ajudaAtualizarEditor(); }

function _ajudaGuiasEditor() {
  return ajudaResolverGuias(_ajudaLinhas, { incluirSecretaria: _ajudaEd.escopo === 'secretaria' });
}
function _ajudaLinhaDoEscopo(chave) {
  const secId = _ajudaSecretariaId();
  return _ajudaLinhas.find(l => l.chave === chave && (_ajudaEd.escopo === 'padrao' ? l.secretaria_id == null : Number(l.secretaria_id) === Number(secId)));
}
function _ajudaSecretariaId() { return usuarioAtual?.secretaria?.id ?? null; }

function _ajWide() { return !!(window.matchMedia && window.matchMedia('(min-width: 900px)').matches); }
if (window.matchMedia) {
  const _mq = window.matchMedia('(min-width: 900px)');
  const _aoMudar = () => { if (document.getElementById('aj-editor-lista') && !document.getElementById('tela-ajuda')?.classList.contains('hidden')) _ajudaAtualizarEditor(); };
  if (_mq.addEventListener) _mq.addEventListener('change', _aoMudar); else if (_mq.addListener) _mq.addListener(_aoMudar);
}

function _ajudaAtualizarEditor() {
  const alvo = document.getElementById('aj-editor-lista');
  if (!alvo) return;
  const guias = _ajudaGuiasEditor();
  const largo = _ajWide();
  let esq = '', dir = '';
  ['solicitante', 'condutor', 'admin'].forEach(p => {
    const lista = guias.filter(g => g.perfil === p);
    esq += `<h3 class="aj-sec">${_AJUDA_PERFIS[p]}</h3>`;
    if (!lista.length) esq += '<p class="aj-nota">Nenhum guia.</p>';
    lista.forEach((g, i) => {
      const tem = !!_ajudaLinhaDoEscopo(g.chave);
      const aberto = _ajudaEd.aberto === g.chave && !_ajudaEd.novo;
      esq += `<div class="aj-item ${aberto ? 'aberto' : ''}"><button type="button" class="aj-item-cab" aria-expanded="${aberto}" onclick="ajudaAbrirItem('${_ajEsc(g.chave)}')">
          <span>${_ajEsc(g.titulo)}</span><span class="aj-flags">${g.visivel ? '' : '<em>oculto</em>'}${tem ? '<em>editado</em>' : ''}</span></button>
        ${aberto && !largo ? _ajudaFormHtml(g, false, tem, i, lista.length) : ''}</div>`;
      if (aberto && largo) dir = _ajudaFormHtml(g, false, tem, i, lista.length);
    });
  });
  if (_ajudaEd.novo) dir = _ajudaFormHtml(_ajudaEd.novo, true);
  if (largo) {
    alvo.innerHTML = `<div class="aj-ed-grid"><div class="aj-ed-esq">${esq}</div><div class="aj-ed-dir">${dir || '<div class="aj-card"><p class="aj-nota" style="margin:0">Escolha um guia na lista para editar, ou toque em <b>Novo guia</b>.</p></div>'}</div></div>`;
  } else {
    alvo.innerHTML = (_ajudaEd.novo ? _ajudaFormHtml(_ajudaEd.novo, true) : '') + esq;
  }
}

function _ajudaFormHtml(g, novo, tem, i, total) {
  const k = _ajEsc(g.chave);
  return `<form class="aj-form aj-card-form" onsubmit="event.preventDefault(); ajudaSalvar('${k}', ${novo ? 'true' : 'false'})">
    <div><label class="aj-lab" for="aj-f-titulo">Título</label><input id="aj-f-titulo" class="aj-busca" maxlength="120" value="${_ajEsc(g.titulo)}" required></div>
    <div><label class="aj-lab" for="aj-f-perfil">Quem vê</label>
    <select id="aj-f-perfil" class="aj-sel" ${novo ? '' : 'disabled'}>${Object.entries(_AJUDA_PERFIS).map(([v, r]) => `<option value="${v}" ${g.perfil === v ? 'selected' : ''}>${r}</option>`).join('')}</select></div>
    <div class="aj-full"><label class="aj-lab" for="aj-f-passos">Passos (um por linha)</label><textarea id="aj-f-passos" class="aj-busca" rows="8" maxlength="4000">${_ajEsc(_ajPassosTexto(g))}</textarea></div>
    <div class="aj-full"><label class="aj-lab" for="aj-f-dica">Dica (opcional)</label><input id="aj-f-dica" class="aj-busca" maxlength="500" value="${_ajEsc(g.dica || '')}"></div>
    <label class="aj-chk aj-full"><input type="checkbox" id="aj-f-visivel" ${g.visivel !== false ? 'checked' : ''}> Visível para os usuários</label>
    <div class="aj-linha aj-full">
      <button type="submit" class="aj-btn aj-pri">Salvar</button>
      ${novo ? '<button type="button" class="aj-btn" onclick="ajudaCancelarNovo()">Cancelar</button>' : `
        <button type="button" class="aj-btn" ${i === 0 ? 'disabled' : ''} onclick="ajudaMover('${k}', -1)">Subir</button>
        <button type="button" class="aj-btn" ${i === total - 1 ? 'disabled' : ''} onclick="ajudaMover('${k}', 1)">Descer</button>
        ${tem ? `<button type="button" class="aj-btn" onclick="ajudaRestaurar('${k}')">${g.doApp ? 'Restaurar texto padrão' : 'Excluir guia'}</button>` : ''}`}
    </div></form>`;
}

function ajudaAbrirItem(chave) { _ajudaEd.aberto = _ajudaEd.aberto === chave ? null : chave; _ajudaEd.novo = null; _ajudaAtualizarEditor(); }
function ajudaNovoGuia() {
  _ajudaEd.aberto = null;
  _ajudaEd.novo = { chave: 'extra-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), perfil: 'solicitante', titulo: '', passos: '', dica: '', visivel: true, ordem: 500 };
  _ajudaAtualizarEditor();
  document.getElementById('aj-f-titulo')?.focus();
}
function ajudaCancelarNovo() { _ajudaEd.novo = null; _ajudaAtualizarEditor(); }

async function _ajudaGravarLinha(chave, campos) {
  const existente = _ajudaLinhaDoEscopo(chave);
  const secId = _ajudaEd.escopo === 'padrao' ? null : _ajudaSecretariaId();
  if (_ajudaEd.escopo === 'secretaria' && secId == null) throw new Error('Não foi possível identificar a sua secretaria. Atualize a página e tente de novo.');
  if (existente) {
    const { error } = await _sb.from('ajuda_guias').update(campos).eq('id', existente.id);
    if (error) throw error;
  } else {
    const { error } = await _sb.from('ajuda_guias').insert({ secretaria_id: secId, chave, ...campos });
    if (error) throw error;
  }
}
async function _ajudaRecarregarEditor() {
  _ajudaLinhas = await _ajudaBuscarLinhas();
  _ajudaAtualizarEditor();
}

async function ajudaSalvar(chave, novo) {
  const titulo = (document.getElementById('aj-f-titulo')?.value || '').trim();
  const passos = (document.getElementById('aj-f-passos')?.value || '').split('\n').map(s => s.trim()).filter(Boolean).join('\n');
  if (!titulo) return Components.Toast.error('Informe o título do guia.');
  if (!passos) return Components.Toast.error('Escreva pelo menos um passo.');
  const base = novo ? _ajudaEd.novo : _ajudaGuiasEditor().find(g => g.chave === chave);
  const campos = {
    perfil: document.getElementById('aj-f-perfil')?.value || base?.perfil || 'solicitante',
    titulo, passos, dica: (document.getElementById('aj-f-dica')?.value || '').trim() || null,
    visivel: !!document.getElementById('aj-f-visivel')?.checked,
    ordem: base?.ordem ?? 500
  };
  try {
    await _ajudaGravarLinha(chave, campos);
    Components.Toast.success('Guia salvo.');
    if (novo) { _ajudaEd.novo = null; _ajudaEd.aberto = chave; }
    await _ajudaRecarregarEditor();
  } catch (e) { console.error(e); Components.Toast.error('Não foi possível salvar o guia. ' + (e.message || '')); }
}

async function ajudaRestaurar(chave) {
  const g = _ajudaGuiasEditor().find(x => x.chave === chave);
  const linha = _ajudaLinhaDoEscopo(chave);
  if (!g || !linha) return;
  const msg = g.doApp ? `Restaurar o texto padrão de “${g.titulo}”? A sua edição será apagada.` : `Excluir o guia “${g.titulo}”? Não dá para desfazer.`;
  if (!confirm(msg)) return;
  try {
    const { error } = await _sb.from('ajuda_guias').delete().eq('id', linha.id);
    if (error) throw error;
    Components.Toast.success(g.doApp ? 'Texto padrão restaurado.' : 'Guia excluído.');
    _ajudaEd.aberto = null;
    await _ajudaRecarregarEditor();
  } catch (e) { console.error(e); Components.Toast.error('Não foi possível concluir. ' + (e.message || '')); }
}

async function ajudaMover(chave, delta) {
  const g = _ajudaGuiasEditor().find(x => x.chave === chave);
  if (!g) return;
  const lista = _ajudaGuiasEditor().filter(x => x.perfil === g.perfil);
  const i = lista.findIndex(x => x.chave === chave), j = i + delta;
  if (i < 0 || j < 0 || j >= lista.length) return;
  const nova = lista.slice();
  [nova[i], nova[j]] = [nova[j], nova[i]];
  const campos = x => ({ perfil: x.perfil, titulo: x.titulo, passos: x.passos, dica: x.dica || null, visivel: x.visivel });
  try {
    for (let k = 0; k < nova.length; k++) {
      const ordem = (k + 1) * 10;
      if (nova[k].ordem !== ordem) await _ajudaGravarLinha(nova[k].chave, { ...campos(nova[k]), ordem });
    }
    await _ajudaRecarregarEditor();
  } catch (e) { console.error(e); Components.Toast.error('Não foi possível mudar a ordem. ' + (e.message || '')); }
}

window.abrirAjuda = abrirAjuda;
window.carregarAjuda = carregarAjuda;
window.ajudaAba = ajudaAba;
window.abrirAjudaPublica = abrirAjudaPublica;
window.fecharAjudaPublica = fecharAjudaPublica;
window.ajudaBuscar = ajudaBuscar;
window.ajudaSelecionar = ajudaSelecionar;
window.ajudaPraticar = ajudaPraticar;
window.ajudaTrocarEscopo = ajudaTrocarEscopo;
window.ajudaAbrirItem = ajudaAbrirItem;
window.ajudaNovoGuia = ajudaNovoGuia;
window.ajudaCancelarNovo = ajudaCancelarNovo;
window.ajudaSalvar = ajudaSalvar;
window.ajudaRestaurar = ajudaRestaurar;
window.ajudaMover = ajudaMover;
