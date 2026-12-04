import { App, type PlatformAdapter } from '@acp/ui';
import '@acp/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { DesktopBridge } from '../shared/bridge';

declare global {
  interface Window {
    acp: DesktopBridge;
  }
}

const bridge = window.acp;

const platform: PlatformAdapter = {
  kind: 'desktop',
  apiBaseUrl: bridge.config.apiBaseUrl,
  appVersion: bridge.config.appVersion,
  persistsSession: bridge.config.persistsSession,
  getRefreshToken: () => bridge.getRefreshToken(),
  setRefreshToken: (token) => bridge.setRefreshToken(token),
  clearRefreshToken: () => bridge.clearRefreshToken(),
  saveFile: (url, name) => bridge.saveFile(url, name),
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App platform={platform} />
  </StrictMode>,
);
