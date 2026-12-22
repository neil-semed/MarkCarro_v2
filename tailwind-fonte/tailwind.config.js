module.exports = {
  content: ['../index.html','../pages/**/*.js','../*.js','../app.html','../mobile/**/*.{html,js}'],
  theme: { extend: {
    fontFamily: { sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'] },
    colors: { 'mc-azul':'#0B4F9C','mc-azul-escuro':'#0f172a','mc-verde':'#10b981','mc-verde-escuro':'#047857','mc-vermelho':'#ef4444','mc-vermelho-escuro':'#b91c1c','mc-laranja':'#f97316','mc-laranja-escuro':'#c2410c','mc-amarelo':'#f59e0b','mc-teal':'#0d9488' },
    boxShadow: { subtle:'0 1px 2px 0 rgb(0 0 0 / 0.03), 0 1px 6px -1px rgb(0 0 0 / 0.02)', card:'0 4px 6px -1px rgb(0 0 0 / 0.03), 0 2px 4px -2px rgb(0 0 0 / 0.03)', glass:'0 8px 32px 0 rgba(0, 0, 0, 0.08)' }
  } }
};
