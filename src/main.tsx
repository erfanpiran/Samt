import { initializeAppearance } from './ui/appearance';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/fonts.css';
import './ui/styles.css';
import { App } from './ui/App';
import { logToApp } from './ui/bridge';

window.addEventListener('error', (event) => logToApp('error', `window error: ${event.message} (${event.filename}:${event.lineno})`));
window.addEventListener('unhandledrejection', (event) => logToApp('error', `unhandled rejection: ${String(event.reason)}`));

initializeAppearance();
const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
