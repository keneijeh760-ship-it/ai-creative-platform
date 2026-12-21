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
  importLocalMedia: (projectId) => bridge.importLocalMedia(projectId),
  listLocalMedia: (projectId) => bridge.listLocalMedia(projectId),
  indexLocalMedia: (projectId, id) => bridge.indexLocalMedia(projectId, id),
  getLocalMediaIndex: (id) => bridge.getLocalMediaIndex(id),
  runLocalEditAgent: (projectId, instruction, range) => bridge.runLocalEditAgent(projectId, instruction, range),
  compileLocalPreview: (projectId, proposalId) => bridge.compileLocalPreview(projectId, proposalId),
  exportLocalPreview: (projectId, proposalId) => bridge.exportLocalPreview(projectId, proposalId),
  relinkLocalMedia: (projectId, assetId) => bridge.relinkLocalMedia(projectId, assetId),
  renderLocalComposition: (projectId, revision, composition) => bridge.renderLocalComposition(projectId, revision, composition),
  getLocalRenderJob: (jobId) => bridge.getLocalRenderJob(jobId),
  cancelLocalRender: (jobId) => bridge.cancelLocalRender(jobId),
  exportLocalRender: (jobId) => bridge.exportLocalRender(jobId),
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App platform={platform} />
  </StrictMode>,
);
