// ============================================================
// MARKCARRO - Etapa 8: topo (Solicitante/Condutor) e menu do Admin agrupado
// ============================================================
// Só aparência. O menu agrupado NÃO substitui os botões antigos: ele lê quais
// deles estão visíveis (as regras de perfil/permissão continuam todas em
// pages/login.js) e, ao clicar, aciona o botão original. Se um botão estiver
// escondido por permissão, o item some; grupo sem itens some também.

const MENU_ADMIN_GRUPOS = [
  { rotulo: 'Painel da frota', botao: 'btn-painel-frota' },
  { rotulo: 'Dashboard', botao: 'btn-painel-gestor' },
  { rotulo: 'Solicitações', itens: [
    ['btn-gerenciamento-solicitacoes', 'Gerenciar Solicitações'],
    ['btn-nova-solicitacao-gestor', 'Nova Solicitação'],
    ['btn-gerenciar-motoboy-documentos', 'Motoboy - Documentos']] },
  { rotulo: 'Agenda', itens: [
    ['btn-ir-agenda', 'Agenda de Corridas'],
    ['btn-agenda-combinada', 'Agenda Combinada']] },
  { rotulo: 'Condutores e KM', itens: [
    ['btn-gerenciar-condutores', 'Condutores'],
    ['btn-gerenciar-frota', 'Designações e KM'],
    ['btn-gerenciar-km', 'Gerenciar Km']] },
  { rotulo: 'Cadastros', itens: [
    ['btn-gerenciar-unidades', 'Unidades'],
    ['btn-gerenciar-locais', 'Locais'],
    ['btn-gerenciar-cooperativas', 'Cooperativas'],
    ['btn-gerenciar-veiculos', 'Veículos']] },
  { rotulo: 'Acesso', badge: true, itens: [
    ['btn-gerenciar-usuarios', 'Usuários'],
    ['btn-gerenciar-perfis-acesso', 'Perfis de Acesso'],
    ['btn-gerenciar-secretarias', 'Secretarias']] },
  { rotulo: 'Relatórios', botao: 'btn-relatorios' },
  { rotulo: 'Avisos', botao: 'btn-avisos' }
];

let _maAberto = null;       // índice do grupo com menu aberto
let _maAgendado = false;

function _maVisivel(id) {
  const b = document.getElementById(id);
  return !!b && !b.classList.contains('hidden');
}
function _maAtivo(id) { return !!document.getElementById(id)?.classList.contains('active'); }
function _maEsc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function _maBadgePendentes() {
  const el = document.getElementById('badge-cadastros-pendentes');
  if (!el || el.classList.contains('hidden')) return '';
  return (el.textContent || '').trim();
}

function renderizarMenuAdmin() {
  const nav = document.getElementById('menu-admin');
  if (!nav) return;
  const grupos = MENU_ADMIN_GRUPOS.map((g, i) => {
    if (g.botao) return _maVisivel(g.botao) ? { ...g, i, direto: true, ativa: _maAtivo(g.botao) } : null;
    const itens = g.itens.filter(([id]) => _maVisivel(id)).map(([id, r]) => ({ id, rotulo: r, ativa: _maAtivo(id) }));
    return itens.length ? { ...g, i, itens, ativa: itens.some(x => x.ativa) } : null;
  }).filter(Boolean);

  const html = grupos.map(g => {
    const badge = g.badge ? _maBadgePendentes() : '';
    const marca = badge ? ` <span class="ma-badge" aria-label="${_maEsc(badge)} pendentes">${_maEsc(badge)}</span>` : '';
    if (g.direto) {
      return `<button type="button" class="ma-aba${g.ativa ? ' ativa' : ''}" data-ma="${g.i}"${g.ativa ? ' aria-current="page"' : ''}>${_maEsc(g.rotulo)}</button>`;
    }
    return `<button type="button" class="ma-aba${g.ativa ? ' ativa' : ''}" data-ma="${g.i}" aria-haspopup="menu" aria-expanded="${_maAberto === g.i ? 'true' : 'false'}">${_maEsc(g.rotulo)}${marca}<span class="ma-seta" aria-hidden="true">▾</span></button>`;
  }).join('');
  nav._grupos = grupos;
  if (nav._html !== html) {           // só redesenha quando algo mudou (preserva foco e rolagem)
    const foco = document.activeElement && document.activeElement.closest && document.activeElement.closest('#menu-admin') ? document.activeElement.getAttribute('data-ma') : null;
    const rolagem = nav.scrollLeft;
    nav.innerHTML = html; nav._html = html; nav.scrollLeft = rolagem;
    if (foco != null) nav.querySelector(`[data-ma="${foco}"]`)?.focus();
  }
  if (_maAberto != null && !grupos.some(g => g.i === _maAberto)) fecharMenuAdmin();
}

function _maAgendar() {
  if (_maAgendado) return;
  _maAgendado = true;
  requestAnimationFrame(() => { _maAgendado = false; renderizarMenuAdmin(); if (_maAberto != null) _maMontarPainel(); });
}

function _maPainel() {
  let p = document.getElementById('ma-painel');
  if (!p) {
    p = document.createElement('div');
    p.id = 'ma-painel'; p.setAttribute('role', 'menu'); p.hidden = true;
    const f = document.createElement('div');
    f.id = 'ma-fundo'; f.hidden = true; f.addEventListener('click', fecharMenuAdmin);
    document.body.appendChild(f); document.body.appendChild(p);
    p.addEventListener('click', (e) => {
      const it = e.target.closest('[data-ma-id]');
      if (!it) return;
      const id = it.getAttribute('data-ma-id');
      fecharMenuAdmin();
      document.getElementById(id)?.click();
    });
    p.addEventListener('keydown', (e) => {
      const itens = [...p.querySelectorAll('.ma-item')];
      const k = itens.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); itens[(k + 1) % itens.length]?.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); itens[(k - 1 + itens.length) % itens.length]?.focus(); }
    });
  }
  return p;
}

function _maMontarPainel() {
  const nav = document.getElementById('menu-admin');
  const g = (nav?._grupos || []).find(x => x.i === _maAberto);
  const aba = nav?.querySelector(`[data-ma="${_maAberto}"]`);
  if (!g || !g.itens || !aba) { fecharMenuAdmin(); return; }
  const p = _maPainel();
  p.innerHTML = `<span class="ma-tit">${_maEsc(g.rotulo)}</span>` + g.itens.map(x =>
    `<button type="button" role="menuitem" class="ma-item${x.ativa ? ' ativa' : ''}" data-ma-id="${x.id}">${_maEsc(x.rotulo)}</button>`).join('');
  const celular = window.matchMedia('(max-width:767.98px)').matches;
  p.hidden = false;
  document.getElementById('ma-fundo').hidden = !celular;
  if (!celular) {
    const r = aba.getBoundingClientRect();
    p.style.top = `${Math.round(r.bottom + 2)}px`;
    p.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - p.offsetWidth - 8)))}px`;
  } else { p.style.top = ''; p.style.left = ''; }
}

function abrirMenuAdmin(i, foco) {
  _maAberto = i;
  _maMontarPainel();
  document.querySelectorAll('#menu-admin [data-ma]').forEach(b => b.setAttribute('aria-expanded', b.getAttribute('data-ma') === String(i) ? 'true' : 'false'));
  if (foco) document.querySelector('#ma-painel .ma-item')?.focus();
}

function fecharMenuAdmin() {
  _maAberto = null;
  const p = document.getElementById('ma-painel'); if (p) p.hidden = true;
  const f = document.getElementById('ma-fundo'); if (f) f.hidden = true;
  document.querySelectorAll('#menu-admin [data-ma][aria-expanded="true"]').forEach(b => b.setAttribute('aria-expanded', 'false'));
}

function iniciarMenuAdmin() {
  const nav = document.getElementById('menu-admin');
  if (!nav || nav._pronto) return;
  nav._pronto = true;
  nav.addEventListener('click', (e) => {
    const aba = e.target.closest('[data-ma]');
    if (!aba) return;
    const i = parseInt(aba.getAttribute('data-ma'), 10);
    const g = (nav._grupos || []).find(x => x.i === i);
    if (!g) return;
    if (g.direto) { fecharMenuAdmin(); document.getElementById(g.botao)?.click(); return; }
    if (_maAberto === i) fecharMenuAdmin(); else abrirMenuAdmin(i);
  });
  nav.addEventListener('keydown', (e) => {
    const aba = e.target.closest('[data-ma]');
    if (!aba) return;
    if (e.key === 'ArrowDown' && aba.getAttribute('aria-haspopup')) { e.preventDefault(); abrirMenuAdmin(parseInt(aba.getAttribute('data-ma'), 10), true); }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const abas = [...nav.querySelectorAll('[data-ma]')]; const k = abas.indexOf(aba);
      abas[(k + (e.key === 'ArrowRight' ? 1 : -1) + abas.length) % abas.length]?.focus();
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && _maAberto != null) { const i = _maAberto; fecharMenuAdmin(); document.querySelector(`#menu-admin [data-ma="${i}"]`)?.focus(); } });
  document.addEventListener('click', (e) => { if (_maAberto != null && !e.target.closest('#menu-admin') && !e.target.closest('#ma-painel')) fecharMenuAdmin(); });
  window.addEventListener('resize', () => { if (_maAberto != null) _maMontarPainel(); });
  // Rolar as abas no celular não fecha o menu (a folha inferior não depende da posição da aba).
  nav.addEventListener('scroll', () => { if (_maAberto != null && !window.matchMedia('(max-width:767.98px)').matches) _maMontarPainel(); }, { passive: true });

  // Acompanha os botões originais (visibilidade, aba ativa, contador de pendentes).
  const origem = document.getElementById('header-nav-admin');
  if (origem) new MutationObserver(_maAgendar).observe(origem, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  renderizarMenuAdmin();
}

// ---------- Topo "modelo A" (Solicitante e Condutor) ----------
function _tmPrimeiroNome() {
  const n = String((typeof usuarioAtual !== 'undefined' && usuarioAtual && usuarioAtual.nome) || '').trim().split(/\s+/)[0] || '';
  return n ? n.charAt(0).toLocaleUpperCase('pt-BR') + n.slice(1).toLocaleLowerCase('pt-BR') : '';
}

function atualizarTopoMarcaA() {
  const ola = document.getElementById('topo-ola');
  const sec = document.getElementById('topo-secretaria');
  if (!ola || !sec) return;
  const nome = _tmPrimeiroNome();
  ola.textContent = nome ? `Olá, ${nome}` : 'Olá';
  const s = (typeof usuarioAtual !== 'undefined' && usuarioAtual) ? usuarioAtual.secretaria : null;
  const txt = (s && (s.sigla || s.nome)) || document.getElementById('header-subtitle')?.textContent || '';
  sec.title = (s && s.nome) || txt;
  sec.textContent = txt;
}

document.addEventListener('DOMContentLoaded', iniciarMenuAdmin);
if (document.readyState !== 'loading') iniciarMenuAdmin();

window.renderizarMenuAdmin = renderizarMenuAdmin;
window.fecharMenuAdmin = fecharMenuAdmin;
window.atualizarTopoMarcaA = atualizarTopoMarcaA;
