import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';
import { warmupHaptics } from './utils/haptics';

void warmupHaptics();

const isNativeShell =
  typeof window !== 'undefined' &&
  ('__TAURI_INTERNALS__' in window ||
    '__TAURI__' in window ||
    'Capacitor' in window ||
    window.location.protocol === 'tauri:' ||
    window.location.protocol === 'capacitor:');

if (
  !isNativeShell &&
  typeof window !== 'undefined' &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
) {
  const win = window as Window & {
    __echoShelfApplyPwaUpdate?: () => Promise<void>;
    __echoShelfPwaUpdateReady?: boolean;
  };
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      win.__echoShelfPwaUpdateReady = true;
      window.dispatchEvent(new CustomEvent('echoshelf-pwa-update-ready'));
    },
  });
  win.__echoShelfApplyPwaUpdate = async () => {
    await updateSW(true);
  };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
