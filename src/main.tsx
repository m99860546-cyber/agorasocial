import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from './contexts/I18nContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { App } from './App';
import './index.css';

function renderFatalFallback(target: HTMLElement | null, errorLike: unknown, label: string): void {
  if (!target) return;
  const errObj = errorLike instanceof Error ? errorLike : null;
  const message = (errObj?.message || String(errorLike || 'Erreur inconnue au démarrage.')).trim();
  const stack = (errObj?.stack || '').trim();

  target.textContent = '';

  const wrapper = document.createElement('div');
  wrapper.style.minHeight = '100vh';
  wrapper.style.background = '#0A0A0C';
  wrapper.style.color = '#F2F0EB';
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';
  wrapper.style.padding = '20px';
  wrapper.style.fontFamily = 'system-ui, -apple-system, sans-serif';

  const card = document.createElement('div');
  card.style.width = '100%';
  card.style.maxWidth = '640px';
  card.style.borderRadius = '16px';
  card.style.border = '1px solid rgba(185, 28, 28, 0.6)';
  card.style.background = '#141418';
  card.style.padding = '24px';

  const eyebrow = document.createElement('p');
  eyebrow.textContent = `Studio Vidéo 10+ · ${label}`;
  eyebrow.style.fontSize = '11px';
  eyebrow.style.letterSpacing = '0.18em';
  eyebrow.style.textTransform = 'uppercase';
  eyebrow.style.color = '#C9A24B';
  eyebrow.style.margin = '0 0 8px';

  const title = document.createElement('h1');
  title.textContent = "Erreur critique lors du chargement";
  title.style.fontSize = '20px';
  title.style.margin = '0 0 12px';

  const msgEl = document.createElement('p');
  msgEl.textContent = message;
  msgEl.style.fontFamily = 'monospace';
  msgEl.style.fontSize = '13px';
  msgEl.style.color = '#F87171';
  msgEl.style.wordBreak = 'break-word';
  msgEl.style.margin = '0 0 12px';

  card.appendChild(eyebrow);
  card.appendChild(title);
  card.appendChild(msgEl);

  if (stack) {
    const pre = document.createElement('pre');
    pre.textContent = stack;
    pre.style.maxHeight = '220px';
    pre.style.overflow = 'auto';
    pre.style.borderRadius = '8px';
    pre.style.border = '1px solid #2A2A32';
    pre.style.background = '#0A0A0C';
    pre.style.padding = '12px';
    pre.style.fontSize = '11px';
    pre.style.color = '#D6D3CD';
    pre.style.whiteSpace = 'pre-wrap';
    pre.style.wordBreak = 'break-word';
    pre.style.margin = '0 0 16px';
    card.appendChild(pre);
  }

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = "Recharger l'application";
  btn.style.background = '#B91C1C';
  btn.style.color = '#F2F0EB';
  btn.style.border = 'none';
  btn.style.borderRadius = '10px';
  btn.style.padding = '12px 20px';
  btn.style.fontSize = '14px';
  btn.style.fontWeight = '600';
  btn.style.cursor = 'pointer';
  btn.onclick = () => window.location.reload();
  card.appendChild(btn);

  wrapper.appendChild(card);
  target.appendChild(wrapper);
}

const rootElement = typeof document !== 'undefined' ? document.getElementById('root') : null;

if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    if (rootElement && rootElement.childElementCount === 0) {
      renderFatalFallback(rootElement, event.error || event.message, 'Erreur JavaScript');
    }
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (rootElement && rootElement.childElementCount === 0) {
      renderFatalFallback(rootElement, event.reason, 'Promesse rejetée');
    }
  });
}

if (rootElement) {
  try {
    createRoot(rootElement).render(
      <StrictMode>
        <ErrorBoundary>
          <I18nProvider>
            <App />
          </I18nProvider>
        </ErrorBoundary>
      </StrictMode>
    );
  } catch (err) {
    renderFatalFallback(rootElement, err, 'Montage React impossible');
  }
}
