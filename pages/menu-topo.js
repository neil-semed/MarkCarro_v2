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
    ['btn-gerenciar-km', 'Gerenciar Km'],
    ['btn-km-avaliacoes', 'Km e avaliações']] },
  { rotulo: 'Cadastros', itens: [
    ['btn-gerenciar-unidades', 'Unidades'],
    ['btn-gerenciar-locais', 'Locais'],
    ['btn-gerenciar-cooperativas', 'Cooperativas'],
    ['btn-gerenciar-veiculos', 'Veículos']] },
  { rotulo: 'Acesso', badge: true, itens: [
    ['btn-gerenciar-usuarios', 'Usuários'],
    ['btn-privacidade', 'Privacidade'],
    ['btn-gerenciar-perfis-acesso', 'Perfis de Acesso'],
    ['btn-gerenciar-secretarias', 'Secretarias']] },
  { rotulo: 'Relatórios', botao: 'btn-relatorios' },
  { rotulo: 'Avisos', botao: 'btn-avisos' }
];

// Ícones dos itens dos menus (esboço esboco_menus_icones, opção A): traço fino, cor própria por item.
// Só aparência: o clique continua acionando o botão original (data-ma-id).
const MA_ICONES = {
  'btn-gerenciamento-solicitacoes': ['#044AAA', '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>'],
  'btn-nova-solicitacao-gestor': ['#0E8F63', '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'],
  'btn-gerenciar-motoboy-documentos': ['#D97706', '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'],
  'btn-ir-agenda': ['#7C3AED', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>'],
  'btn-agenda-combinada': ['#0E7490', '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'],
  'btn-gerenciar-condutores': ['#E4242B', '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M5.5 16c.6-1.6 2-2.3 3.5-2.3s2.9.7 3.5 2.3M15 10h3M15 14h3"/>'],
  'btn-gerenciar-frota': ['#0E8F63', '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7"/>'],
  'btn-privacidade': ['#7C3AED', '<path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>'],
  'btn-km-avaliacoes': ['#0E8F63', '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z"/>'],
  'btn-gerenciar-km': ['#D97706', '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/>'],
  'btn-gerenciar-unidades': ['#2563EB', '<path d="M4 21V5l8-2 8 2v16M2 21h20"/><path d="M9 9h2M13 9h2M9 13h2M13 13h2M10 21v-4h4v4"/>'],
  'btn-gerenciar-locais': ['#0E8F63', '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>'],
  'btn-gerenciar-cooperativas': ['#0E7490', '<path d="M21 3L3 10l7 3 3 7z"/><path d="M10 13l11-10"/>'],
  'btn-gerenciar-veiculos': ['#E4242B', '<path d="M3 15v-3l2-5h14l2 5v3"/><path d="M3 15h18v3H3z"/><path d="M7 18v2M17 18v2M6 12h12"/>'],
  'btn-gerenciar-usuarios': ['#7C3AED', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3-5.5 6.5-5.5s6 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.5 0 4 1.5 4.5 4.5"/>'],
  'btn-gerenciar-perfis-acesso': ['#9333EA', '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'],
  'btn-gerenciar-secretarias': ['#0F766E', '<path d="M3 9l9-5 9 5z"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 21h18"/>']
};
// Ícones das abas diretas do topo (como no Bora Lá: só as abas sem submenu levam ícone).
const MA_ICONES_ABA = {
  'btn-painel-frota': ['#0E7490', '<path d="M3 7h11v9H3z"/><path d="M14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>'],
  'btn-painel-gestor': ['#044AAA', '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'],
  'btn-relatorios': ['#B45309', '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M9 17v-3M12 17v-6M15 17v-4"/>'],
  'btn-avisos': ['#D97706', '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>']
};
function _maIconeAba(id) {
  const ic = MA_ICONES_ABA[id];
  if (!ic) return '';
  return `<span class="ma-ic" style="color:${ic[0]}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ic[1]}</svg></span>`;
}
function _maIcone(id) {
  const ic = MA_ICONES[id];
  if (!ic) return '';
  return `<span class="ma-ic" style="color:${ic[0]}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ic[1]}</svg></span>`;
}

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
      return `<button type="button" class="ma-aba${g.ativa ? ' ativa' : ''}" data-ma="${g.i}"${g.ativa ? ' aria-current="page"' : ''}>${_maIconeAba(g.botao)}${_maEsc(g.rotulo)}</button>`;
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
    `<button type="button" role="menuitem" class="ma-item${x.ativa ? ' ativa' : ''}" data-ma-id="${x.id}">${_maIcone(x.id)}<span class="ma-rot">${_maEsc(x.rotulo)}</span></button>`).join('');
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
