import './pwa/install';
import { registerPwaWorker } from './pwa/workerLifecycle';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Cache public immutable build assets only. API, auth and workspace data stay network-only.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const registerWorker = () => {
    void registerPwaWorker(navigator.serviceWorker);
  };
  if (document.readyState === 'complete') registerWorker();
  else window.addEventListener('load', registerWorker, { once: true });
}
