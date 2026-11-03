import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/legado-tema.css';
import { aplicarLegadoTema } from './lib/legadoTema';
import { registrarServiceWorker } from './lib/push';
import { recarregarParaVersaoNova } from './lib/carregarTela';

aplicarLegadoTema();
registrarServiceWorker();

// Vite avisa quando falha o pré-carregamento de uma tela (arquivo de versão antiga após deploy).
window.addEventListener('vite:preloadError', (evento) => {
  if (recarregarParaVersaoNova()) evento.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
