// Gestor Auto: modo claro ou escuro antes de desenhar a tela (sem piscar).
// A LeadVox não manda o tema para o aplicativo: vale a escolha feita aqui (botão sol/lua), senão o modo do aparelho.
(() => {
 let t = '';
 try { t = localStorage.getItem('gestor-tema') || ''; } catch {}
 if (t !== 'claro' && t !== 'escuro') t = matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro';
 document.documentElement.dataset.tema = t;
})();
