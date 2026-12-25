import { contextBridge, ipcRenderer } from 'electron';
import {
  type DesktopBridge,
  type DesktopConfig,
  type LocalEditProposalView,
  type LocalMediaAsset,
  type LocalMediaIndexView,
  type LocalAddClipResultView,
  type LocalHistoryView,
  type LocalRelinkResultView,
  type LocalProjectContentView,
  type LocalProjectList,
  type LocalProjectManifest,
  type LocalRenderJobView,
  IPC,
} from '../shared/bridge';
import { parseAddClipInput, parseConfirmFlag, parseLocalAddClipResult, parseLocalAssetId, parseLocalCheckpointResult, parseLocalEditInput, parseLocalHistoryView, parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectList, parseLocalProjectName, parseLocalProjectView } from '../shared/local-project-view';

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
  listLocalProjects: async () => parseLocalProjectList(await ipcRenderer.invoke(IPC.localProjectsList)) as LocalProjectList,
  createLocalProject: async (name) =>
    parseLocalProjectView(await ipcRenderer.invoke(IPC.localProjectsCreate, parseLocalProjectName(name))) as LocalProjectManifest,
  renameLocalProject: async (projectId, name) =>
    parseLocalProjectView(
      await ipcRenderer.invoke(IPC.localProjectsRename, parseLocalProjectId(projectId), parseLocalProjectName(name)),
    ) as LocalProjectManifest,
  getLocalProject: async (projectId) =>
    parseLocalProjectView(await ipcRenderer.invoke(IPC.localProjectsGet, parseLocalProjectId(projectId))) as LocalProjectManifest,
  getLocalProjectContent: async (projectId) =>
    parseLocalProjectContentView(await ipcRenderer.invoke(IPC.localProjectContentGet, parseLocalProjectId(projectId))) as LocalProjectContentView,
  importLocalProjectMedia: async (projectId) =>
    ipcRenderer.invoke(IPC.localProjectMediaImport, parseLocalProjectId(projectId)) as Promise<LocalMediaAsset[]>,
  addLocalClip: async (projectId, payload) =>
    parseLocalAddClipResult(
      await ipcRenderer.invoke(IPC.localProjectAddClip, parseLocalProjectId(projectId), parseAddClipInput(payload)),
    ) as LocalAddClipResultView,
  moveLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectMoveClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'MoveClip')),
    ) as LocalProjectContentView,
  trimLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectTrimClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'TrimClip')),
    ) as LocalProjectContentView,
  splitLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectSplitClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SplitClip')),
    ) as LocalProjectContentView,
  removeLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectRemoveClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveClip')),
    ) as LocalProjectContentView,
  undoLocalEdit: async (projectId) =>
    parseLocalProjectContentView(await ipcRenderer.invoke(IPC.localProjectUndo, parseLocalProjectId(projectId))) as LocalProjectContentView,
  redoLocalEdit: async (projectId) =>
    parseLocalProjectContentView(await ipcRenderer.invoke(IPC.localProjectRedo, parseLocalProjectId(projectId))) as LocalProjectContentView,
  getLocalProjectHistory: async (projectId) =>
    parseLocalHistoryView(await ipcRenderer.invoke(IPC.localProjectHistoryGet, parseLocalProjectId(projectId))) as LocalHistoryView,
  checkpointLocalProject: async (projectId) =>
    parseLocalCheckpointResult(await ipcRenderer.invoke(IPC.localProjectCheckpoint, parseLocalProjectId(projectId))),
  relinkLocalProjectMedia: async (projectId, assetId) =>
    ipcRenderer.invoke(IPC.localProjectMediaRelink, parseLocalProjectId(projectId), parseLocalAssetId(assetId)) as Promise<LocalRelinkResultView>,
  confirmLocalProjectRelink: async (projectId, assetId, confirmed) =>
    ipcRenderer.invoke(
      IPC.localProjectMediaRelinkConfirm,
      parseLocalProjectId(projectId),
      parseLocalAssetId(assetId),
      parseConfirmFlag(confirmed),
    ) as Promise<LocalMediaAsset | null>,
  addLocalTrack: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectAddTrack, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'AddTrack')),
    ) as LocalProjectContentView,
  renameLocalTrack: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectRenameTrack, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RenameTrack')),
    ) as LocalProjectContentView,
  reorderLocalTracks: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectReorderTracks, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'ReorderTracks')),
    ) as LocalProjectContentView,
  removeLocalTrack: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectRemoveTrack, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveTrack')),
    ) as LocalProjectContentView,
  linkLocalClips: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectLinkClips, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'LinkClips')),
    ) as LocalProjectContentView,
  unlinkLocalClips: async (projectId, payload) =>
    parseLocalProjectContentView(
      await ipcRenderer.invoke(IPC.localProjectUnlinkClips, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'UnlinkClips')),
    ) as LocalProjectContentView,
  repairLocalLinks: async (projectId) =>
    parseLocalProjectContentView(await ipcRenderer.invoke(IPC.localProjectRepairLinks, parseLocalProjectId(projectId))) as LocalProjectContentView,
};

contextBridge.exposeInMainWorld('acp', bridge);
