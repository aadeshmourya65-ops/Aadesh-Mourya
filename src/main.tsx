import { createRoot } from 'react-dom/client';
import { LanguageProvider } from './i18n/index.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    __opmMounted?: boolean;
    __opmBootFail?: (reason?: string) => void;
    __opmHardReload?: (clearLocks?: boolean) => void;
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      const key = 'opm_chunk_reload_once';
      if (!window.sessionStorage.getItem(key)) {
        window.sessionStorage.setItem(key, '1');
        if (window.__opmHardReload) {
          window.__opmHardReload(false);
        } else {
          window.location.reload();
        }
      }
    } catch {
      // Ignore restricted storage in private WebViews
    }
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <LanguageProvider>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </LanguageProvider>
    );
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err || 'Unknown startup error');
    rootEl.innerHTML =
      '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f8fafc;font-family:system-ui,sans-serif;text-align:center">' +
      '<div style="max-width:380px;background:#fff;border:1px solid #fecaca;border-radius:20px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,0.06)">' +
      '<h2 style="margin:0 0 8px;font-size:17px;color:#172B4D;font-weight:800">OPM MART Startup Error</h2>' +
      '<p id="opm-mount-err" style="margin:0 0 16px;font-size:12px;color:#b91c1c;background:#fef2f2;padding:10px;border-radius:10px;word-break:break-word;"></p>' +
      '<button type="button" onclick="window.__opmHardReload ? window.__opmHardReload(true) : window.location.reload()" style="width:100%;padding:12px 20px;border:none;border-radius:12px;background:#1565C0;color:#fff;font-weight:700;cursor:pointer">Reload OPM MART</button>' +
      '</div></div>';
    const msgNode = document.getElementById('opm-mount-err');
    if (msgNode) msgNode.textContent = errMsg;
  }
}
