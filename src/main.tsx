import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './styles/legado-tema.css';
import { aplicarLegadoTema } from './lib/legadoTema';
import { registrarServiceWorker } from './lib/push';
import { limparParametroRecarga, recarregarParaVersaoNova } from './lib/carregarTela';
import { ErroTela } from './components/ErroTela';

// Avisa a proteção do index.html que o JS principal carregou (ela só age se isso nunca acontecer).
(window as Window & { __legadoIniciou?: boolean }).__legadoIniciou = true;

limparParametroRecarga();
aplicarLegadoTema();
registrarServiceWorker();

// Vite avisa quando falha o pré-carregamento de uma tela (arquivo de versão antiga após deploy).
window.addEventListener('vite:preloadError', (evento) => {
  if (recarregarParaVersaoNova()) evento.preventDefault();
});

// ErroTela por fora de tudo: um erro no topo (tema, avisos, roteador) também não deixa a tela branca.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErroTela chave="app">
      <App />
    </ErroTela>
  </StrictMode>
);
