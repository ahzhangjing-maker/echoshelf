import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import './index.css';
import App from './App';

// Only register Web PWA Service Worker in standard web browsers (skip inside Tauri / Capacitor native shells)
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
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
