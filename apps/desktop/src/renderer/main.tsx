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
  agents: bridge.agents,
  captions: bridge.captions,
  recording: bridge.recording,
  cutouts: bridge.cutouts,
  speech: bridge.speech ?? undefined,
  splitting: bridge.splitting,
  appInfo: bridge.appInfo,
  licence: bridge.licence,
  posting: bridge.posting,
  projectTools: bridge.projectTools,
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
  renderLocalComposition: (projectId, revision, composition, options) => bridge.renderLocalComposition(projectId, revision, composition, options),
  getLocalRenderJob: (jobId) => bridge.getLocalRenderJob(jobId),
  cancelLocalRender: (jobId) => bridge.cancelLocalRender(jobId),
  exportLocalRender: (jobId) => bridge.exportLocalRender(jobId),
  listLocalProjects: () => bridge.listLocalProjects(),
  createLocalProject: (name, format) => bridge.createLocalProject(name, format),
  renameLocalProject: (projectId, name) => bridge.renameLocalProject(projectId, name),
  getLocalProject: (projectId) => bridge.getLocalProject(projectId),
  getLocalProjectContent: (projectId) => bridge.getLocalProjectContent(projectId),
  importLocalProjectMedia: (projectId) => bridge.importLocalProjectMedia(projectId),
  addLocalSound: (projectId, soundId) => bridge.addLocalSound(projectId, soundId),
  loadMusic: async (id) => new Blob([await bridge.readMusic(id)], { type: 'audio/mpeg' }),
  addLocalRecording: (projectId, recording) => bridge.addLocalRecording(projectId, recording),
  addLocalClip: (projectId, payload) => bridge.addLocalClip(projectId, payload),
  moveLocalClip: (projectId, payload) => bridge.moveLocalClip(projectId, payload),
  trimLocalClip: (projectId, payload) => bridge.trimLocalClip(projectId, payload),
  splitLocalClip: (projectId, payload) => bridge.splitLocalClip(projectId, payload),
  removeLocalClip: (projectId, payload) => bridge.removeLocalClip(projectId, payload),
  undoLocalEdit: (projectId) => bridge.undoLocalEdit(projectId),
  redoLocalEdit: (projectId) => bridge.redoLocalEdit(projectId),
  getLocalProjectHistory: (projectId) => bridge.getLocalProjectHistory(projectId),
  checkpointLocalProject: (projectId) => bridge.checkpointLocalProject(projectId),
  relinkLocalProjectMedia: (projectId, assetId) => bridge.relinkLocalProjectMedia(projectId, assetId),
  confirmLocalProjectRelink: (projectId, assetId, confirmed) => bridge.confirmLocalProjectRelink(projectId, assetId, confirmed),
  addLocalTrack: (projectId, payload) => bridge.addLocalTrack(projectId, payload),
  renameLocalTrack: (projectId, payload) => bridge.renameLocalTrack(projectId, payload),
  reorderLocalTracks: (projectId, payload) => bridge.reorderLocalTracks(projectId, payload),
  removeLocalTrack: (projectId, payload) => bridge.removeLocalTrack(projectId, payload),
  linkLocalClips: (projectId, payload) => bridge.linkLocalClips(projectId, payload),
  unlinkLocalClips: (projectId, payload) => bridge.unlinkLocalClips(projectId, payload),
  repairLocalLinks: (projectId) => bridge.repairLocalLinks(projectId),
  getLocalDirectorStatus: () => bridge.getLocalDirectorStatus(),
  cancelLocalEditAgent: (projectId) => bridge.cancelLocalEditAgent(projectId),
  getLocalWaveform: (projectId, assetId) => bridge.getLocalWaveform(projectId, assetId),
  retimeLocalMedia: (projectId, input) => bridge.retimeLocalMedia(projectId, input),
  cleanLocalSound: (projectId, assetId, settings) => bridge.cleanLocalSound(projectId, assetId, settings),
  measureLocalSound: (projectId, parts) => bridge.measureLocalSound(projectId, parts),
  matchLocalSound: (projectId, assetId, otherId, near) => bridge.matchLocalSound(projectId, assetId, otherId, near),
  findLocalPauses: (projectId, assetId) => bridge.findLocalPauses(projectId, assetId),
  smoothCopies: (projectId, on) => bridge.smoothCopies(projectId, on),
  findLocalBeats: (projectId, assetId) => bridge.findLocalBeats(projectId, assetId),
  setLocalClipEffects: (projectId, payload) => bridge.setLocalClipEffects(projectId, payload),
  setLocalTrackState: (projectId, payload) => bridge.setLocalTrackState(projectId, payload),
  setLocalVisuals: (projectId, payload) => bridge.setLocalVisuals(projectId, payload),
  setLocalFrame: (projectId, payload) => bridge.setLocalFrame(projectId, payload),
  applyLocalEditBatch: (projectId, payload) => bridge.applyLocalEditBatch(projectId, payload),
};

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <App platform={platform} />
  </StrictMode>,
);
