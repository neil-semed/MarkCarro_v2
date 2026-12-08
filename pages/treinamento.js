// ============================================================
// MARKCARRO - Modo treinamento (Solicitante e Motorista)
// ============================================================
// Pratica o app com dados FICTÍCIOS. Nada é lido nem gravado no Supabase,
// nenhum e-mail é enviado e nenhum registro é feito:
//   1) o client do Supabase (window.supabase) é trocado, enquanto o
//      treinamento durar, por um banco EM MEMÓRIA - mesmas chamadas
//      (from/select/insert/update/delete/rpc/auth), mas tudo some ao sair;
//   2) window.fetch é interceptado: chamadas ao Supabase, ao km-bridge, à
//      agenda do Bora Lá e às Edge Functions de e-mail não saem do aparelho;
//   3) nada é salvo em sessionStorage/localStorage (recarregar a página
//      volta ao login) e "Sair" recarrega a página, limpando tudo.
// As telas reais (Painel, Nova solicitação, Minhas solicitações, Hoje,
// Próximas, Agenda geral, KM, Alertas) são as mesmas do uso normal.
// ============================================================

window.MODO_TREINAMENTO = false;

(function () {
  'use strict';

  const EMAIL_SOL = 'maria.exemplo@treinamento.local';
  const EMAIL_SOL2 = 'joana.exemplo@treinamento.local';
  const EMAIL_SOL3 = 'pedro.exemplo@treinamento.local';
  const EMAIL_CON = 'carlos.exemplo@treinamento.local';
  const EMAIL_CON2 = 'rita.exemplo@treinamento.local';
  const EMAIL_ADM = 'admin.exemplo@treinamento.local';

  let _original = null;      // { client: {...}, fetch, funcoes: {...} }
  let _banco = null;
  let _kmStore = [];
  let _guia = null;          // { passos, indice }
  let _sessaoReal = null;    // sessão real (sessionStorage) de quem abriu o treinamento já logado

  // ---------- datas (Brasília) ----------
  function _hoje() {
    try { if (typeof dataLocalISO === 'function') return dataLocalISO(); } catch (e) {}
    const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function _somarDias(iso, n) {
    const d = new Date(iso + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function _clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  // ---------- dados fictícios ----------
  function _semente() {
    const h = _hoje();
    const agora = new Date().toISOString();
    const base = { ativo: true, perfil_acesso_id: null, ver_agenda_geral: true };
    const profiles = [
      { ...base, id: 'treino-sol-1', nome: 'Maria Exemplo', email: EMAIL_SOL, tipo: 'solicitante', telefone: '(31) 90000-0001', unidade: 'EM Exemplo', setor: 'Secretaria' },
      { ...base, id: 'treino-sol-2', nome: 'Joana Exemplo', email: EMAIL_SOL2, tipo: 'solicitante', telefone: '(31) 90000-0002', unidade: 'EM Exemplo', setor: 'Secretaria' },
      { ...base, id: 'treino-sol-3', nome: 'Pedro Exemplo', email: EMAIL_SOL3, tipo: 'solicitante', telefone: '(31) 90000-0003', unidade: 'Creche Exemplo', setor: 'Direção' },
      { ...base, id: 'treino-con-1', nome: 'Carlos Exemplo', email: EMAIL_CON, tipo: 'condutor', telefone: '(31) 90000-0011', placa: 'TRE-1A23', modelo: 'Van Exemplo', capacidade: 15, categoria: 'Van', cnh: '00000000001', validade_cnh: _somarDias(h, 400) },
      { ...base, id: 'treino-con-2', nome: 'Rita Exemplo', email: EMAIL_CON2, tipo: 'condutor', telefone: '(31) 90000-0012', placa: 'TRE-4B56', modelo: 'Carro Exemplo', capacidade: 4, categoria: 'Carro', cnh: '00000000002', validade_cnh: _somarDias(h, 500) },
      { ...base, id: 'treino-adm-1', nome: 'Admin Exemplo', email: EMAIL_ADM, tipo: 'admin', telefone: '(31) 90000-0099' }
    ];
    const sec = 'Secretaria de Educação (exemplo)';
    const sol = (id, quem, tel, dias, hs, hr, status, ida, volta, origem, destino, qtd, just, ext) => ({
      id, email_solicitante: quem, telefone_solicitante: tel,
      unidade: quem === EMAIL_SOL3 ? 'Creche Exemplo' : 'EM Exemplo', setor: quem === EMAIL_SOL3 ? 'Direção' : 'Secretaria',
      data_solicitacao: _somarDias(h, Math.min(dias, 0) - 2) + 'T12:00:00.000Z',
      data_viagem: _somarDias(h, dias), hora_saida: hs, hora_retorno: hr, origem, destino,
      justificativa: just, tipo_viagem: 'Motorista', qtd_pessoas: qtd, status,
      condutor_ida: ida || null, condutor_volta: volta || null, editado_pelo_solicitante: false, ...(ext || {})
    });
    const solicitacoes = [
      sol(9001, EMAIL_SOL, '(31) 90000-0001', 0, '08:00', '09:30', 'Confirmada', EMAIL_CON, EMAIL_CON, 'EM Exemplo', sec, 3, 'Reunião pedagógica (exemplo)'),
      sol(9002, EMAIL_SOL2, '(31) 90000-0002', 0, '14:00', '16:00', 'Confirmada', EMAIL_CON, EMAIL_CON2, 'EM Exemplo', 'Biblioteca Exemplo', 2, 'Retirada de livros (exemplo)'),
      sol(9003, EMAIL_SOL3, '(31) 90000-0003', 0, '10:30', '11:00', 'Confirmada', EMAIL_CON2, null, 'Creche Exemplo', sec, 1, 'Entrega de documentos (exemplo)'),
      sol(9004, EMAIL_SOL, '(31) 90000-0001', 1, '07:30', '11:30', 'Pendente', null, null, 'EM Exemplo', 'Quadra Exemplo', 12, 'Aula de educação física (exemplo)'),
      sol(9005, EMAIL_SOL2, '(31) 90000-0002', 1, '13:00', '14:00', 'Confirmada', EMAIL_CON, EMAIL_CON, 'EM Exemplo', sec, 2, 'Formação de professores (exemplo)'),
      sol(9006, EMAIL_SOL, '(31) 90000-0001', 3, '09:00', '12:00', 'Em Análise', null, null, 'EM Exemplo', 'Creche Exemplo', 4, 'Visita técnica (exemplo)'),
      sol(9007, EMAIL_SOL3, '(31) 90000-0003', 5, '08:00', '09:00', 'Confirmada', EMAIL_CON, null, 'Creche Exemplo', 'EM Exemplo', 2, 'Reunião de pais (exemplo)'),
      sol(9008, EMAIL_SOL, '(31) 90000-0001', -1, '08:00', '09:00', 'Confirmada', EMAIL_CON, EMAIL_CON, 'EM Exemplo', sec, 2, 'Entrega de relatório (exemplo)'),
      sol(9009, EMAIL_SOL, '(31) 90000-0001', -3, '14:00', '15:00', 'Cancelada', null, null, 'EM Exemplo', 'Biblioteca Exemplo', 3, 'Viagem cancelada (exemplo)'),
      sol(9010, EMAIL_SOL, '(31) 90000-0001', -7, '09:00', '10:00', 'Confirmada', EMAIL_CON2, EMAIL_CON2, 'EM Exemplo', 'Quadra Exemplo', 5, 'Evento esportivo (exemplo)')
    ];
    const notificacoes = [
      { id: 8001, email_destinatario: EMAIL_SOL, tipo: 'viagem_confirmada', mensagem: 'Sua viagem de hoje às 08:00 foi confirmada (exemplo).', lida: false, data_hora: agora },
      { id: 8002, email_destinatario: EMAIL_SOL, tipo: 'aviso', mensagem: 'Bem-vinda ao treinamento: estes avisos são fictícios.', lida: true, data_hora: _somarDias(h, -1) + 'T12:00:00.000Z' },
      { id: 8003, email_destinatario: EMAIL_CON, tipo: 'nova_viagem', mensagem: 'Você foi escalado para uma viagem de hoje às 08:00 (exemplo).', lida: false, data_hora: agora },
      { id: 8004, email_destinatario: EMAIL_CON, tipo: 'aviso', mensagem: 'Bem-vindo ao treinamento: estes avisos são fictícios.', lida: true, data_hora: _somarDias(h, -1) + 'T12:00:00.000Z' }
    ];
    return {
      profiles, solicitacoes, notificacoes,
      tabelas_apoio: [
        { id: 1, unidade: 'EM Exemplo', setor: 'Secretaria', email: EMAIL_SOL2 },
        { id: 2, unidade: 'EM Exemplo', setor: 'Coordenação', email: null },
        { id: 3, unidade: 'Creche Exemplo', setor: 'Direção', email: EMAIL_SOL3 }
      ],
      locais: [
        { id: 1, nome: 'Secretaria de Educação (exemplo)' }, { id: 2, nome: 'EM Exemplo' }, { id: 3, nome: 'Creche Exemplo' },
        { id: 4, nome: 'Biblioteca Exemplo' }, { id: 5, nome: 'Quadra Exemplo' }
      ],
      unidades: [
        { id: 1, nome: 'EM Exemplo', endereco: 'Rua Exemplo, 100', telefone: '(31) 3000-0000', email: 'em.exemplo@treinamento.local', ativo: true },
        { id: 2, nome: 'Creche Exemplo', endereco: 'Rua Exemplo, 200', telefone: '(31) 3000-0001', email: 'creche.exemplo@treinamento.local', ativo: true }
      ],
      cooperativas: [], config_sistema: [], perfis_acesso: [], destinatarios_relatorio: [], registros_km: [], solicitacoes_historico_status: []
    };
  }

  // ---------- banco em memória (imita o client do Supabase) ----------
  function _valor(v) { return v === undefined ? null : v; }
  function _cmp(a, b) {
    if (a == null && b == null) return 0;
    if (a == null) return 1;
    if (b == null) return -1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    const sa = String(a), sb = String(b);
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }
  function _igual(a, b) {
    if (a == null || b == null) return a == null && b == null;
    return String(a) === String(b);
  }
  function _predicado(col, op, val) {
    return r => {
      const a = r[col];
      switch (op) {
        case 'eq': return _igual(a, val);
        case 'neq': return !_igual(a, val);
        case 'gt': return a != null && _cmp(a, val) > 0;
        case 'gte': return a != null && _cmp(a, val) >= 0;
        case 'lt': return a != null && _cmp(a, val) < 0;
        case 'lte': return a != null && _cmp(a, val) <= 0;
        case 'is': return val === null || val === 'null' ? a == null : _igual(a, val);
        case 'in': return (Array.isArray(val) ? val : String(val).replace(/^\(|\)$/g, '').split(',')).some(x => _igual(a, x));
        case 'like':
        case 'ilike': {
          if (a == null) return false;
          const re = new RegExp('^' + String(val).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', op === 'ilike' ? 'i' : '');
          return re.test(String(a));
        }
        default: return true;
      }
    };
  }
  function _predicadoOr(expr) {
    const partes = String(expr).split(',').map(p => {
      const m = p.match(/^([^.]+)\.([^.]+)\.(.*)$/);
      return m ? _predicado(m[1], m[2], m[3]) : () => false;
    });
    return r => partes.some(f => f(r));
  }

  class Consulta {
    constructor(banco, tabela) {
      this.banco = banco; this.tabela = tabela; this.op = 'select';
      this.filtros = []; this.ordens = []; this.limite = null; this.faixa = null;
      this.modo = null; this.payload = null; this.devolve = false; this.cols = '*'; this.opts = {}; this.upOpts = {};
    }
    select(cols, opts) {
      if (this.op === 'select') { this.cols = cols || '*'; this.opts = opts || {}; }
      else { this.devolve = true; this.cols = cols || '*'; }
      return this;
    }
    insert(p) { this.op = 'insert'; this.payload = p; return this; }
    update(p) { this.op = 'update'; this.payload = p; return this; }
    upsert(p, o) { this.op = 'upsert'; this.payload = p; this.upOpts = o || {}; return this; }
    delete() { this.op = 'delete'; return this; }
    _f(fn) { this.filtros.push(fn); return this; }
    eq(c, v) { return this._f(_predicado(c, 'eq', v)); }
    neq(c, v) { return this._f(_predicado(c, 'neq', v)); }
    gt(c, v) { return this._f(_predicado(c, 'gt', v)); }
    gte(c, v) { return this._f(_predicado(c, 'gte', v)); }
    lt(c, v) { return this._f(_predicado(c, 'lt', v)); }
    lte(c, v) { return this._f(_predicado(c, 'lte', v)); }
    is(c, v) { return this._f(_predicado(c, 'is', v)); }
    in(c, v) { return this._f(_predicado(c, 'in', v)); }
    like(c, v) { return this._f(_predicado(c, 'like', v)); }
    ilike(c, v) { return this._f(_predicado(c, 'ilike', v)); }
    not(c, op, v) { const f = _predicado(c, op, v); return this._f(r => !f(r)); }
    or(expr) { return this._f(_predicadoOr(expr)); }
    match(obj) { Object.keys(obj || {}).forEach(k => this.eq(k, obj[k])); return this; }
    order(col, o) { this.ordens.push({ col, asc: !(o && o.ascending === false) }); return this; }
    limit(n) { this.limite = n; return this; }
    range(a, b) { this.faixa = [a, b]; return this; }
    single() { this.modo = 'single'; return this; }
    maybeSingle() { this.modo = 'maybe'; return this; }
    abortSignal() { return this; }
    then(ok, err) { return this._executar().then(ok, err); }
    catch(err) { return this._executar().catch(err); }
    finally(fn) { return this._executar().finally(fn); }

    _linhas() { return this.banco[this.tabela] || (this.banco[this.tabela] = []); }
    _casa(r) { return this.filtros.every(f => f(r)); }
    _projetar(r) {
      if (!this.cols || this.cols === '*' || /[()]/.test(this.cols)) return _clone(r);
      const o = {};
      this.cols.split(',').map(c => c.trim()).filter(Boolean).forEach(c => { o[c] = _valor(r[c]); });
      return o;
    }
    _proximoId() {
      const l = this._linhas();
      if (this.tabela === 'profiles') return 'treino-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      return l.reduce((m, r) => (typeof r.id === 'number' && r.id > m ? r.id : m), 10000) + 1;
    }
    _preencher(r) {
      const novo = { ...r };
      if (novo.id == null) novo.id = this._proximoId();
      if (this.tabela === 'solicitacoes') {
        if (!novo.status) novo.status = 'Pendente';
        if (!novo.data_solicitacao) novo.data_solicitacao = new Date().toISOString();
        if (novo.editado_pelo_solicitante == null) novo.editado_pelo_solicitante = false;
      }
      if (this.tabela === 'notificacoes') {
        if (!novo.data_hora) novo.data_hora = new Date().toISOString();
        if (novo.lida == null) novo.lida = false;
      }
      if (!novo.created_at) novo.created_at = new Date().toISOString();
      return novo;
    }
    _fecho(linhas, extra) {
      let data;
      if (this.modo === 'single') {
        if (linhas.length !== 1) return Promise.resolve({ data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' }, count: null });
        data = linhas[0];
      } else if (this.modo === 'maybe') data = linhas[0] || null;
      else data = linhas;
      return Promise.resolve({ data, error: null, count: extra && extra.count != null ? extra.count : null, status: 200 });
    }
    _executar() {
      const todas = this._linhas();
      if (this.op === 'select') {
        let r = todas.filter(x => this._casa(x));
        this.ordens.slice().reverse().forEach(o => { r = r.slice().sort((a, b) => (o.asc ? 1 : -1) * _cmp(a[o.col], b[o.col])); });
        const total = r.length;
        if (this.faixa) r = r.slice(this.faixa[0], this.faixa[1] + 1);
        if (this.limite != null) r = r.slice(0, this.limite);
        if (this.opts && this.opts.head) return Promise.resolve({ data: null, error: null, count: total });
        return this._fecho(r.map(x => this._projetar(x)), { count: this.opts && this.opts.count ? total : null });
      }
      if (this.op === 'insert') {
        const arr = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(p => this._preencher(p));
        arr.forEach(x => todas.push(x));
        return this.devolve ? this._fecho(arr.map(x => this._projetar(x))) : Promise.resolve({ data: null, error: null, count: null });
      }
      if (this.op === 'update') {
        const alvo = todas.filter(x => this._casa(x));
        alvo.forEach(x => Object.assign(x, _clone(this.payload)));
        return this.devolve ? this._fecho(alvo.map(x => this._projetar(x))) : Promise.resolve({ data: null, error: null, count: null });
      }
      if (this.op === 'delete') {
        this.banco[this.tabela] = todas.filter(x => !this._casa(x));
        return Promise.resolve({ data: null, error: null, count: null });
      }
      if (this.op === 'upsert') {
        const chave = this.upOpts.onConflict || (this.tabela === 'config_sistema' ? 'chave' : 'id');
        const arr = (Array.isArray(this.payload) ? this.payload : [this.payload]);
        const feitos = arr.map(p => {
          const ja = p[chave] != null ? todas.find(x => _igual(x[chave], p[chave])) : null;
          if (ja) { Object.assign(ja, _clone(p)); return ja; }
          const novo = this._preencher(p); todas.push(novo); return novo;
        });
        return this.devolve ? this._fecho(feitos.map(x => this._projetar(x))) : Promise.resolve({ data: null, error: null, count: null });
      }
      return Promise.resolve({ data: null, error: null });
    }
  }

  // ---------- client falso ----------
  function _clienteFalso() {
    const usuario = () => {
      const u = window.usuarioAtual || (typeof usuarioAtual !== 'undefined' ? usuarioAtual : null);
      return { id: (u && u.id) || 'treino', email: (u && u.email) || EMAIL_SOL };
    };
    const recusa = (msg) => async () => ({ data: { user: null, session: null }, error: { message: msg || 'Indisponível no modo treinamento.' } });
    const auth = {
      getSession: async () => ({ data: { session: { access_token: 'treinamento', user: usuario() } }, error: null }),
      getUser: async () => ({ data: { user: usuario() }, error: null }),
      signOut: async () => ({ error: null }),
      signInWithPassword: recusa(), signUp: recusa(), updateUser: recusa(), resetPasswordForEmail: recusa(),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
    };
    const canal = { on() { return canal; }, subscribe() { return canal; }, unsubscribe() { return Promise.resolve('ok'); } };
    return {
      from: (t) => new Consulta(_banco, t),
      rpc: async () => ({ data: [], error: null }),
      auth,
      channel: () => canal,
      removeChannel: async () => 'ok',
      getChannels: () => []
    };
  }

  // ---------- fetch falso ----------
  function _resp(obj) {
    return Promise.resolve(new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  }
  function _kmBridge(corpo) {
    const a = corpo && corpo.action;
    if (a === 'registrar') {
      const reg = { id: 'km-treino-' + (_kmStore.length + 1), email_condutor: corpo.email_condutor, data: corpo.data, km_inicial: corpo.km_inicial, km_final: null };
      _kmStore.push(reg); return { data: _clone(reg) };
    }
    if (a === 'buscar_data') return { data: _clone(_kmStore.find(r => r.email_condutor === corpo.email_condutor && r.data === corpo.data) || null) };
    if (a === 'buscar_periodo') return { data: _clone(_kmStore.filter(r => r.email_condutor === corpo.email_condutor && r.data >= corpo.data_ini && r.data <= corpo.data_fim).sort((x, y) => (x.data < y.data ? 1 : -1))) };
    if (a === 'atualizar') {
      const r = _kmStore.find(x => String(x.id) === String(corpo.id));
      if (r) { ['km_inicial', 'km_final', 'data', 'ajustado'].forEach(k => { if (corpo[k] !== undefined) r[k] = corpo[k]; }); }
      return { data: _clone(r || null) };
    }
    if (a === 'excluir') { _kmStore = _kmStore.filter(x => String(x.id) !== String(corpo.id)); return {}; }
    if (a === 'listar_todos') return { data: _clone(_kmStore) };
    return { data: [] };
  }
  function _fetchTreinamento(input, init) {
    const url = typeof input === 'string' ? input : ((input && input.url) || '');
    if (/km-bridge/i.test(url)) {
      let corpo = {};
      try { corpo = JSON.parse((init && init.body) || '{}'); } catch (e) {}
      return _resp(_kmBridge(corpo));
    }
    if (/agenda-veiculos/i.test(url)) return _resp({ data: [] });
    if (/supabase\.co|supabase\.in|brevo|sendinblue|functions\/v1/i.test(url)) return _resp({ ignorado: true, treinamento: true });
    return _original.fetch(input, init);
  }

  // ---------- trocas (liga/desliga) ----------
  function _trocarClient() {
    const sb = window.supabase;
    if (!sb) return;
    const falso = _clienteFalso();
    const nomes = ['from', 'rpc', 'auth', 'channel', 'removeChannel', 'getChannels'];
    _original.client = {};
    nomes.forEach(n => {
      _original.client[n] = { proprio: Object.prototype.hasOwnProperty.call(sb, n), valor: sb[n] };
      try { Object.defineProperty(sb, n, { value: falso[n], configurable: true, writable: true, enumerable: true }); } catch (e) { try { sb[n] = falso[n]; } catch (e2) {} }
    });
    ['functions', 'storage', 'realtime'].forEach(n => {
      _original.client[n] = { proprio: Object.prototype.hasOwnProperty.call(sb, n), valor: sb[n], descr: Object.getOwnPropertyDescriptor(sb, n) };
      const bloqueio = { invoke: async () => ({ data: null, error: { message: 'Indisponível no modo treinamento.' } }), from: () => ({ upload: async () => ({ data: null, error: { message: 'Indisponível no modo treinamento.' } }) }) };
      try { Object.defineProperty(sb, n, { value: bloqueio, configurable: true, writable: true, enumerable: true }); } catch (e) {}
    });
  }
  function _restaurarClient() {
    const sb = window.supabase;
    if (!sb || !_original || !_original.client) return;
    Object.keys(_original.client).forEach(n => {
      const o = _original.client[n];
      try {
        if (o.proprio) Object.defineProperty(sb, n, o.descr || { value: o.valor, configurable: true, writable: true, enumerable: true });
        else delete sb[n];
      } catch (e) {}
    });
  }

  // Funções globais trocadas enquanto o treinamento durar.
  function _trocarFuncoes() {
    const novas = {
      // nada de sessão gravada no aparelho
      salvarSessao: function () {},
      // "Sair" encerra o treinamento (recarrega a página), sem tocar no login real
      fazerLogout: function () { sairTreinamento(); },
      // senha de verdade não se altera no treinamento
      abrirAlterarSenha: function () { Components.Toast.info('Alterar senha não está disponível no modo treinamento.'); }
    };
    _original.funcoes = {};
    Object.keys(novas).forEach(n => { _original.funcoes[n] = window[n]; window[n] = novas[n]; });
  }
  function _restaurarFuncoes() {
    if (!_original || !_original.funcoes) return;
    Object.keys(_original.funcoes).forEach(n => { window[n] = _original.funcoes[n]; });
  }

  // ---------- interface: faixa e guia ----------
  const LOSANGO = '<svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" style="flex:none"><path d="M16 2 30 16 16 30 2 16z" fill="#F5B800" stroke="#0F1F2E" stroke-width="2" stroke-linejoin="round"/><path d="M16 9v9M16 21.5v1" stroke="#0F1F2E" stroke-width="2.4" stroke-linecap="round"/></svg>';

  function _injetarCss() {
    if (document.getElementById('css-modo-treinamento')) return;
    const st = document.createElement('style');
    st.id = 'css-modo-treinamento';
    st.textContent = `
      #faixa-treinamento{position:sticky;top:0;z-index:60;height:48px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 8px 0 16px;background:#FFF6D6;border-bottom:1px solid #E8C440;font-size:14px;line-height:1.25;color:#0F172A}
      #faixa-treinamento .tr-t{display:flex;align-items:center;gap:12px;min-width:0}
      #faixa-treinamento b{font-weight:600}
      #faixa-treinamento small{display:block;font-size:12px;color:#5A6B7D}
      #faixa-treinamento button{min-height:44px;padding:0 12px;border:0;background:none;color:#1E40AF;font-weight:600;font-size:14px;cursor:pointer;white-space:nowrap}
      body.modo-treinamento #app-principal > header{top:48px}
      #guia-treinamento{margin:12px 16px 0;background:#fff;border:1px solid #D6DEE6;border-radius:12px;padding:12px 16px;box-shadow:0 1px 2px rgba(15,31,46,.05)}
      #guia-treinamento .tr-marcos{display:flex;align-items:center;list-style:none;margin:0 0 8px;padding:0}
      #guia-treinamento .tr-marcos li{width:24px;height:24px;border-radius:50%;border:2px solid #D6DEE6;display:grid;place-items:center;font-size:12px;font-weight:600;background:#fff;color:#5A6B7D;flex:none}
      #guia-treinamento .tr-marcos li.feito{background:#1E40AF;border-color:#1E40AF;color:#fff}
      #guia-treinamento .tr-marcos li.atual{border-color:#1E40AF;color:#1E40AF}
      #guia-treinamento .tr-seg{flex:1;height:2px;background:#D6DEE6}
      #guia-treinamento .tr-seg.feito{background:#1E40AF}
      #guia-treinamento h4{margin:0 0 2px;font-size:16px;font-weight:600;color:#0F172A}
      #guia-treinamento p{margin:0;font-size:14px;color:#44566A}
      #guia-treinamento .tr-bt{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
      #guia-treinamento .tr-bt button{min-height:44px;padding:0 16px;border-radius:8px;border:1px solid #D6DEE6;background:#fff;font-weight:500;font-size:14px;cursor:pointer}
      #guia-treinamento .tr-bt button.tr-pri{background:#1E40AF;border-color:#1E40AF;color:#fff}
      #guia-treinamento .tr-bt button.tr-leve{border-color:transparent;color:#1E40AF;margin-left:auto}
      #guia-treinamento .tr-inst{margin-top:12px}
      #guia-treinamento .tr-inst span{display:block;font-size:13px;font-weight:600;color:#44566A;margin-bottom:6px}
      #guia-treinamento .tr-inst div{display:flex;gap:8px}
      #guia-treinamento .tr-inst a{flex:1;min-height:44px;display:flex;align-items:center;justify-content:center;border:1.5px solid #1E40AF;border-radius:8px;color:#1E40AF;font-weight:600;font-size:14px;text-decoration:none;background:#fff}
      #guia-treinamento.tr-recolhido .tr-corpo{display:none}
    `;
    document.head.appendChild(st);
  }

  function _montarFaixa() {
    _removerFaixa();
    const app = document.getElementById('app-principal');
    if (!app) return;
    const f = document.createElement('div');
    f.id = 'faixa-treinamento';
    f.setAttribute('role', 'status');
    f.innerHTML = `<span class="tr-t">${LOSANGO}<span><b>Modo treinamento</b><small>Dados fictícios. Nada é gravado nem enviado.</small></span></span><button type="button" onclick="sairTreinamento()">Sair</button>`;
    app.insertBefore(f, app.firstChild);
    document.body.classList.add('modo-treinamento');
  }
  function _removerFaixa() {
    document.getElementById('faixa-treinamento')?.remove();
    document.getElementById('guia-treinamento')?.remove();
    document.body.classList.remove('modo-treinamento');
  }

  const PASSOS = {
    solicitante: [
      { t: 'Este é o seu painel', d: 'Resumo das suas solicitações e das do seu setor.', abrir: 'abrirDashboardSolicitante', instalar: true },
      { t: 'Faça uma nova solicitação', d: 'Informe data, horários, origem, destino e passageiros e toque em Enviar. Aqui nada é gravado.', abrir: 'abrirNovaSolicitacao' },
      { t: 'Acompanhe suas solicitações', d: 'Veja o status de cada viagem. Pendentes podem ser editadas ou canceladas.', abrir: 'abrirMinhasSolicitacoes' },
      { t: 'Veja as viagens do dia', d: 'Mostra as viagens de uma data e os motoristas escalados.', abrir: 'abrirViagensDoDia' },
      { t: 'Confira os alertas', d: 'Avisos sobre aprovação e horário das suas viagens.', abrir: 'abrirTelaNotificacoes' }
    ],
    condutor: [
      { t: 'Este é o seu painel', d: 'Resumo das suas viagens e do seu km.', abrir: 'abrirDashboardCondutor', instalar: true },
      { t: 'Estas são as viagens de hoje', d: 'Cada cartão mostra horário, trajeto e quem pediu.', abrir: 'abrirPainelDoDia' },
      { t: 'Veja as próximas viagens', d: 'As viagens dos próximos dias em que você está escalado.', abrir: 'abrirProximasAgendas' },
      { t: 'Consulte a agenda geral', d: 'Filtre por data, motorista, origem e destino.', abrir: 'abrirAgendaCondutor' },
      { t: 'Registre o km', d: 'Informe o km inicial e o final do dia. Aqui nada é gravado.', abrir: 'abrirRegistroKm' }
    ]
  };

  // Passo 1: links das apresentações de instalação (Android e iPhone). Some se o app já está instalado.
  function _appInstalado() {
    try {
      return !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true ||
        !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
    } catch (e) { return false; }
  }
  function _blocoInstalar() {
    if (_appInstalado()) return '';
    const base = 'https://neil-semed.github.io/MarkCarro_v2/apresentacoes/';
    const iph = (typeof _ajudaLinkIphone === 'function') ? _ajudaLinkIphone() : base + 'Instalacao_iPhone.html';
    return `<div class="tr-inst"><span>Instalar o app no celular:</span><div>
      <a href="${base}Instalacao_Android.html" target="_blank" rel="noopener">🤖 Android</a>
      <a href="${iph}" target="_blank" rel="noopener">🍎 iPhone</a></div></div>`;
  }

  function _desenharGuia() {
    if (!_guia) return;
    let g = document.getElementById('guia-treinamento');
    const main = document.getElementById('main-content');
    if (!g) {
      g = document.createElement('section');
      g.id = 'guia-treinamento';
      g.setAttribute('aria-label', 'Guia do treinamento');
      if (main && main.parentNode) main.parentNode.insertBefore(g, main); else return;
    }
    const { passos, indice } = _guia;
    const total = passos.length;
    let marcos = '';
    for (let i = 0; i < total; i++) {
      const cls = i < indice ? 'feito' : (i === indice ? 'atual' : '');
      marcos += `<li class="${cls}">${i + 1}</li>` + (i < total - 1 ? `<span class="tr-seg ${i < indice ? 'feito' : ''}"></span>` : '');
    }
    const p = passos[indice];
    const ultimo = indice === total - 1;
    g.innerHTML = `<div class="tr-corpo"><ol class="tr-marcos" aria-label="Passo ${indice + 1} de ${total}">${marcos}</ol>
      <h4>${p.t}</h4><p>${p.d}</p>${p.instalar ? _blocoInstalar() : ''}
      <div class="tr-bt">${indice > 0 ? '<button type="button" onclick="treinamentoPasso(-1)">Voltar</button>' : ''}
      ${ultimo ? '<button type="button" class="tr-pri" onclick="sairTreinamento()">Concluir treinamento</button>' : '<button type="button" class="tr-pri" onclick="treinamentoPasso(1)">Próximo passo</button>'}
      <button type="button" class="tr-leve" onclick="treinamentoAlternarGuia()">Ocultar guia</button></div></div>
      <button type="button" class="tr-bt tr-mostrar" style="display:none;min-height:44px;border:0;background:none;color:#1E40AF;font-weight:600;font-size:14px;cursor:pointer;padding:0" onclick="treinamentoAlternarGuia()">Mostrar guia (passo ${indice + 1} de ${total})</button>`;
    _aplicarRecolhido(g);
  }
  function _aplicarRecolhido(g) {
    const rec = g.classList.contains('tr-recolhido');
    const m = g.querySelector('.tr-mostrar');
    if (m) m.style.display = rec ? 'block' : 'none';
  }
  function _abrirPasso() {
    if (!_guia) return;
    const p = _guia.passos[_guia.indice];
    _desenharGuia();
    const fn = window[p.abrir];
    if (typeof fn === 'function') { try { fn(); } catch (e) { console.warn('[treinamento] passo:', e); } }
  }

  window.treinamentoPasso = function (delta) {
    if (!_guia) return;
    const novo = _guia.indice + delta;
    if (novo < 0 || novo >= _guia.passos.length) return;
    _guia.indice = novo;
    _abrirPasso();
  };
  window.treinamentoAlternarGuia = function () {
    const g = document.getElementById('guia-treinamento');
    if (!g) return;
    g.classList.toggle('tr-recolhido');
    _aplicarRecolhido(g);
  };

  // ---------- entrada e saída ----------
  window.alternarAcessoTreinamento = function () {
    const painel = document.getElementById('treino-opcoes');
    const botao = document.getElementById('treino-alternar');
    if (!painel || !botao) return;
    const abrir = painel.classList.contains('hidden');
    painel.classList.toggle('hidden', !abrir);
    botao.setAttribute('aria-expanded', abrir ? 'true' : 'false');
    const seta = document.getElementById('treino-seta');
    if (seta) seta.textContent = abrir ? '▴' : '▾';
  };

  window.iniciarTreinamento = async function (perfil) {
    if (window.MODO_TREINAMENTO) return;
    const tipo = perfil === 'condutor' ? 'condutor' : 'solicitante';
    if (!window.supabase) { Components.Toast.error('Treinamento indisponível: a biblioteca do sistema não carregou.'); return; }

    // Guarda a sessão real: sair do treinamento volta para ela, sem fazer logoff.
    try { _sessaoReal = sessionStorage.getItem('markcarro_usuario'); } catch (e) { _sessaoReal = null; }
    _banco = _semente();
    _kmStore = tipo === 'condutor'
      ? [{ id: 'km-treino-0', email_condutor: EMAIL_CON, data: _somarDias(_hoje(), -1), km_inicial: 12000, km_final: 12045 }]
      : [];
    _original = { fetch: window.fetch.bind(window) };

    _trocarClient();
    window.fetch = _fetchTreinamento;
    _trocarFuncoes();
    window.MODO_TREINAMENTO = true;

    const p = _banco.profiles.find(x => x.email === (tipo === 'condutor' ? EMAIL_CON : EMAIL_SOL));
    usuarioAtual = {
      id: p.id, nome: p.nome, email: p.email, tipo: p.tipo, telefone: p.telefone, unidade: p.unidade, setor: p.setor,
      placa: p.placa, modelo: p.modelo, capacidade: p.capacidade, categoria: p.categoria, cnh: p.cnh, validade_cnh: p.validade_cnh,
      ativo: true, ver_agenda_geral: true, perfil_acesso_id: null
    };

    _injetarCss();
    try { document.getElementById('form-login')?.reset(); } catch (e) {}
    try { carregarSaudacao(); } catch (e) { console.warn('[treinamento]', e); }
    try { await carregarPainelPorPerfil(); } catch (e) { console.warn('[treinamento]', e); }
    _montarFaixa();
    _guia = { passos: PASSOS[tipo], indice: 0 };
    // carregarPainelPorPerfil abre a tela inicial do perfil; o guia começa no passo 1.
    _abrirPasso();
    try { Components.Toast.info('Modo treinamento: dados fictícios, nada é gravado.'); } catch (e) {}
  };

  window.sairTreinamento = function () {
    if (!window.MODO_TREINAMENTO) return;
    try { pararAvisosTempoReal(); } catch (e) {}
    _removerFaixa();
    _restaurarFuncoes();
    _restaurarClient();
    if (_original && _original.fetch) window.fetch = _original.fetch;
    window.MODO_TREINAMENTO = false;
    _guia = null; _banco = null; _kmStore = [];
    // Quem já estava logado continua logado; quem veio da tela de login volta para ela.
    try { if (_sessaoReal) sessionStorage.setItem('markcarro_usuario', _sessaoReal); else sessionStorage.removeItem('markcarro_usuario'); } catch (e) {}
    _sessaoReal = null;
    // Recarrega: limpa qualquer dado fictício que tenha ficado em memória nas telas.
    window.location.reload();
  };
})();
