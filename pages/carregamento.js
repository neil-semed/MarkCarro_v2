// ============================================================
// MARKCARRO - Etapa 10: tela de carregamento (como no Bora Lá)
// ============================================================
// Aparece depois do login / ao reabrir o app, enquanto o painel do perfil busca
// os dados. Só fica visível se a espera passar de 0,45 s (CSS). Some sozinha
// quando não há mais buscas em andamento; trava de segurança de 20 s.

(function () {
  let pendentes = 0;
  const f0 = window.fetch;
  if (typeof f0 === 'function') {
    window.fetch = function () {
      pendentes++;
      const fim = () => { pendentes = Math.max(0, pendentes - 1); };
      let p;
      try { p = f0.apply(this, arguments); } catch (e) { fim(); throw e; }
      p.then(fim, fim);
      return p;
    };
  }

  let trava = null, vigia = null;

  function mostrarCarregamentoApp() {
    document.body.classList.add('app-carregando');
    clearTimeout(trava);
    trava = setTimeout(ocultarCarregamentoApp, 20000);
  }

  function ocultarCarregamentoApp() {
    clearInterval(vigia); clearTimeout(trava);
    document.body.classList.remove('app-carregando');
  }

  // Espera as buscas terminarem (0 em andamento por 2 verificações seguidas = ~250 ms).
  function finalizarCarregamentoApp() {
    clearInterval(vigia);
    let calmo = 0;
    vigia = setInterval(() => {
      calmo = pendentes === 0 ? calmo + 1 : 0;
      if (calmo >= 2) ocultarCarregamentoApp();
    }, 125);
  }

  window.mostrarCarregamentoApp = mostrarCarregamentoApp;
  window.ocultarCarregamentoApp = ocultarCarregamentoApp;
  window.finalizarCarregamentoApp = finalizarCarregamentoApp;
})();
