import { contextBridge, ipcRenderer } from 'electron';
import {
  type DesktopBridge,
  type DesktopConfig,
  type LocalEditProposalView,
  type LocalMediaAsset,
  type LocalMediaIndexView,
  type LocalRenderJobView,
  IPC,
} from '../shared/bridge';

const config = ipcRenderer.sendSync(IPC.getConfig) as DesktopConfig | null;
if (!config) throw new Error('This page is not allowed to use the desktop bridge');

const bridge: DesktopBridge = {
  config,
  getRefreshToken: () => ipcRenderer.invoke(IPC.sessionGet) as Promise<string | null>,
  setRefreshToken: (token) => ipcRenderer.invoke(IPC.sessionSet, token) as Promise<void>,
  clearRefreshToken: () => ipcRenderer.invoke(IPC.sessionClear) as Promise<void>,
  saveFile: (url, suggestedName) => ipcRenderer.invoke(IPC.saveFile, url, suggestedName) as Promise<{ saved: boolean; path: string | null }>,
  importLocalMedia: (projectId) => ipcRenderer.invoke(IPC.localMediaImport, projectId) as Promise<LocalMediaAsset[]>,
  listLocalMedia: (projectId) => ipcRenderer.invoke(IPC.localMediaList, projectId) as Promise<LocalMediaAsset[]>,
  relinkLocalMedia: (projectId, assetId) =>
    ipcRenderer.invoke(IPC.localMediaRelink, projectId, assetId) as Promise<LocalMediaAsset | null>,
  indexLocalMedia: (projectId, localAssetId) =>
    ipcRenderer.invoke(IPC.localMediaIndex, projectId, localAssetId) as Promise<LocalMediaIndexView>,
  getLocalMediaIndex: (localAssetId) => ipcRenderer.invoke(IPC.localMediaGetIndex, localAssetId) as Promise<LocalMediaIndexView | null>,
  runLocalEditAgent: (projectId, instruction, range) =>
    ipcRenderer.invoke(IPC.localEditAgent, projectId, instruction, range ?? null) as Promise<LocalEditProposalView>,
  compileLocalPreview: (projectId, proposalId) =>
    ipcRenderer.invoke(IPC.localEditCompile, projectId, proposalId) as Promise<{ previewUrl: string }>,
  exportLocalPreview: (projectId, proposalId) =>
    ipcRenderer.invoke(IPC.localEditExport, projectId, proposalId) as Promise<{ saved: boolean; path: string | null }>,
  renderLocalComposition: (projectId, revision, composition) =>
    ipcRenderer.invoke(IPC.localRenderStart, projectId, revision, composition) as Promise<LocalRenderJobView>,
  getLocalRenderJob: (jobId) => ipcRenderer.invoke(IPC.localRenderGet, jobId) as Promise<LocalRenderJobView | null>,
  cancelLocalRender: (jobId) => ipcRenderer.invoke(IPC.localRenderCancel, jobId) as Promise<void>,
  exportLocalRender: (jobId) =>
    ipcRenderer.invoke(IPC.localRenderExport, jobId) as Promise<{ saved: boolean; path: string | null }>,
};

contextBridge.exposeInMainWorld('acp', bridge);
