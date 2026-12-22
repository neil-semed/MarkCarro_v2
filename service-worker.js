// ============================================================
// MARKCARRO - Service Worker
// ============================================================
// Objetivo único: deixar o app instalável e abrir mais rápido/funcionar
// offline para o "esqueleto" (HTML/CSS/JS próprios). NÃO cacheia chamadas
// ao Supabase nem bibliotecas de CDN - dados e libs sempre vêm da rede,
// pra nunca mostrar informação desatualizada (agenda, status de corrida
// etc. mudam o tempo todo). Se a rede cair no meio de uma navegação, cai
// pro cache do app shell; se não tiver nada em cache, deixa o erro normal
// do navegador acontecer.

// IMPORTANTE: sempre que qualquer arquivo do app shell mudar (qualquer .js
// da lista abaixo, index.html etc.), troque este valor. O service worker
// só limpa o cache antigo (função "activate" abaixo) quando este texto
// muda - sem isso, quem já tinha o app aberto/instalado antes fica preso
// vendo os arquivos antigos em cache pra sempre (o "stale" do
// stale-while-revalidate nunca convergia, porque o navegador nem
// verificava se havia um Service Worker novo). Mantenha em sincronia com
// o "?v=" usado nos <script> do index.html.
const CACHE_VERSION = 'markcarro-v20261225a';

const ARQUIVOS_APP_SHELL = [
  './',
  './index.html',
  './vendor/tailwind.css',
  './vendor/bootstrap.min.css',
  './vendor/fonts.css',
  './vendor/supabase.js',
  './vendor/chart.umd.min.js',
  './vendor/chartjs-plugin-datalabels.min.js',
  './vendor/xlsx.full.min.js',
  './vendor/jspdf.umd.min.js',
  './vendor/jspdf.plugin.autotable.min.js',
  './fonts/plus-jakarta-sans-400.woff2',
  './fonts/plus-jakarta-sans-500.woff2',
  './fonts/plus-jakarta-sans-600.woff2',
  './fonts/plus-jakarta-sans-700.woff2',
  './fonts/plus-jakarta-sans-800.woff2',
  './config.js',
  './Supabase/supabase-client.js',
  './api.js',
  './utils.js',
  './components.js',
  './ui-layout.js',
  './app.js',
  './pages/login.js',
  './pages/cadastro.js',
  './pages/nova-solicitacao.js',
  './pages/minhas-solicitacoes.js',
  './pages/dashboard-solicitante.js',
  './pages/viagens-do-dia.js',
  './pages/dashboard-condutor.js',
  './pages/agenda.js',
  './pages/agenda-condutor.js',
  './pages/registro-km.js',
  './pages/painel-dia.js',
  './pages/proximas-agendas.js',
  './pages/avisos-tempo-real.js',
  './pages/gestor.js',
  './pages/gerenciamento-solicitacoes.js',
  './pages/gerenciar-motoboy-documentos.js',
  './pages/gerenciar-condutores.js',
  './pages/gerenciar-km.js',
  './pages/gerenciar-usuarios.js',
  './pages/gerenciar-unidades.js',
  './pages/gerenciar-cooperativas.js',
  './pages/gerenciar-locais.js',
  './pages/gerenciar-veiculos.js',
  './pages/gerenciar-frota.js',
  './pages/painel-frota.js',
  './pages/frota-oficial.js',
  './pages/gerenciar-secretarias.js',
  './pages/gerenciar-perfis-acesso.js',
  './pages/relatorios.js',
  './pages/avisos.js',
  './pages/atualizacao-apk.js',
  './pages/treinamento.js',
  './pages/ajuda.js',
  './pages/menu-topo.js',
  './pages/carregamento.js',
  './pages/notificacoes.js',
  './pages/km-avaliacoes.js',
  './pages/admin-km-avaliacoes.js',
  './pages/privacidade.js',
  './pages/admin-privacidade.js',
  './pages/agenda-combinada.js',
  './estilo-sinalizacao.css',
  './fonts/barlow-400.woff2',
  './fonts/barlow-500.woff2',
  './fonts/barlow-600.woff2',
  './fonts/barlow-sc-600.woff2',
  './pages/alterar-senha.js',
  './manifest.json',
  './favicon.png',
  './logo.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(ARQUIVOS_APP_SHELL.map(u => new Request(u, { cache: 'reload' }))))
      .catch(erro => console.warn('[SW] Falha ao pré-cachear:', erro))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys().then(nomes =>
      Promise.all(nomes.filter(n => n !== CACHE_VERSION).map(n => caches.delete(n)))
    )
  );
  self.clients.claim();
});

function ehChamadaExterna(url) {
  // Supabase (dados/auth) e qualquer outro site: sempre direto da rede.
  // As bibliotecas (Tailwind, Chart.js, SheetJS, Supabase JS, Bootstrap,
  // fontes) agora ficam em vendor/ e fonts/, no próprio site.
  return url.hostname.includes('supabase.co')
    || url.origin !== self.location.origin;
}

self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);

  if (evento.request.method !== 'GET' || ehChamadaExterna(url)) {
    return; // deixa passar direto pra rede, sem interceptar
  }

  // Rede primeiro (revalidando sempre, sem usar o cache HTTP do navegador):
  // toda publicação nova aparece já no próximo carregamento. O cache só
  // serve de reserva quando a rede falha (offline).
  evento.respondWith(
    fetch(evento.request, { cache: 'no-cache' })
      .then(respostaRede => {
        if (respostaRede && respostaRede.ok) {
          const copia = respostaRede.clone();
          caches.open(CACHE_VERSION).then(cache => cache.put(evento.request, copia));
        }
        return respostaRede;
      })
      .catch(() => caches.match(evento.request))
  );
});
