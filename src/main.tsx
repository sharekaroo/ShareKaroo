import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Google Maps Platform Quota Defense (Tier 1: Global Entrypoint)
(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

// Defer PWA Service Worker registration until browser is idle so first render stays instantaneous
if ('serviceWorker' in navigator) {
  const scheduleSW = () => {
    registerSW({ immediate: false });
  };
  if (document.readyState === 'complete') {
    setTimeout(scheduleSW, 1200);
  } else {
    window.addEventListener(
      'load',
      () => {
        if ('requestIdleCallback' in window) {
          (window as Window & { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(
            scheduleSW,
            { timeout: 2500 }
          );
        } else {
          setTimeout(scheduleSW, 1200);
        }
      },
      { once: true }
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
