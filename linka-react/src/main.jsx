import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { watchForNewVersion } from './lib/appUpdate';
import { saveSwConfig } from './lib/swConfig';

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);

// The service worker is what lets Chrome offer "Install LINKA". Only on the built site: during `npm run dev`
// a worker would cache the dev server's files and get in the way.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((e) => console.warn('Service worker not registered', e));
  });
}

// Coming back to the app (or opening it) on an old copy: reload once onto the newest published version.
if (import.meta.env.PROD) { watchForNewVersion(); saveSwConfig(); }
