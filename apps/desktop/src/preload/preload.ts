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
  type LocalDirectorStatus,
  type LocalWaveformView,
  IPC,
} from '../shared/bridge';
import { cleanIpcErrorMessage } from '../shared/ipc-error';
import { createAgentBridge } from './agent-bridge';
import { createCaptionBridge } from './caption-bridge';
import { createCutoutBridge } from './cutout-bridge';
import { createRecordingBridge } from './recording-bridge';
import { createAppInfoBridge, createSpeechBridge, createSplitBridge } from './setup-bridge';
import { createLicenceBridge } from './licence-bridge';
import { createPostingBridge } from './posting-bridge';
import { createProjectBridge } from './project-bridge';
import { parseAddClipInput, parseConfirmFlag, parseLocalAddClipResult, parseLocalAssetId, parseLocalCheckpointResult, parseLocalEditInput, parseLocalHistoryView, parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectList, parseLocalProjectName, parseLocalProjectView } from '../shared/local-project-view';

const config = ipcRenderer.sendSync(IPC.getConfig) as DesktopConfig | null;
if (!config) throw new Error('This page is not allowed to use the desktop bridge');

async function invoke(channel: string, ...args: unknown[]): Promise<unknown> {
  try {
    return (await ipcRenderer.invoke(channel, ...args)) as unknown;
  } catch (error) {
    throw new Error(cleanIpcErrorMessage(error instanceof Error ? error.message : String(error)));
  }
}

const bridge: DesktopBridge = {
  config,
  agents: createAgentBridge(invoke),
  captions: createCaptionBridge(invoke),
  recording: createRecordingBridge(invoke),
  cutouts: createCutoutBridge(invoke),
  speech: process.platform === 'win32' ? createSpeechBridge(invoke) : null,
  splitting: createSplitBridge(invoke),
  appInfo: createAppInfoBridge(invoke),
  licence: createLicenceBridge(invoke),
  posting: createPostingBridge(invoke),
  projectTools: createProjectBridge(invoke),
  getRefreshToken: () => invoke(IPC.sessionGet) as Promise<string | null>,
  setRefreshToken: (token) => invoke(IPC.sessionSet, token) as Promise<void>,
  clearRefreshToken: () => invoke(IPC.sessionClear) as Promise<void>,
  saveFile: (url, suggestedName) => invoke(IPC.saveFile, url, suggestedName) as Promise<{ saved: boolean; path: string | null }>,
  importLocalMedia: (projectId) => invoke(IPC.localMediaImport, projectId) as Promise<LocalMediaAsset[]>,
  listLocalMedia: (projectId) => invoke(IPC.localMediaList, projectId) as Promise<LocalMediaAsset[]>,
  relinkLocalMedia: (projectId, assetId) =>
    invoke(IPC.localMediaRelink, projectId, assetId) as Promise<LocalMediaAsset | null>,
  indexLocalMedia: (projectId, localAssetId) =>
    invoke(IPC.localMediaIndex, projectId, localAssetId) as Promise<LocalMediaIndexView>,
  getLocalMediaIndex: (localAssetId) => invoke(IPC.localMediaGetIndex, localAssetId) as Promise<LocalMediaIndexView | null>,
  runLocalEditAgent: (projectId, instruction, range) =>
    invoke(IPC.localEditAgent, projectId, instruction, range ?? null) as Promise<LocalEditProposalView>,
  compileLocalPreview: (projectId, proposalId) =>
    invoke(IPC.localEditCompile, projectId, proposalId) as Promise<{ previewUrl: string }>,
  exportLocalPreview: (projectId, proposalId) =>
    invoke(IPC.localEditExport, projectId, proposalId) as Promise<{ saved: boolean; path: string | null }>,
  renderLocalComposition: (projectId, revision, composition, options) =>
    invoke(IPC.localRenderStart, projectId, revision, composition, options) as Promise<LocalRenderJobView>,
  getLocalRenderJob: (jobId) => invoke(IPC.localRenderGet, jobId) as Promise<LocalRenderJobView | null>,
  cancelLocalRender: (jobId) => invoke(IPC.localRenderCancel, jobId) as Promise<void>,
  exportLocalRender: (jobId) =>
    invoke(IPC.localRenderExport, jobId) as Promise<{ saved: boolean; path: string | null }>,
  listLocalProjects: async () => parseLocalProjectList(await invoke(IPC.localProjectsList)) as LocalProjectList,
  createLocalProject: async (name, format) =>
    parseLocalProjectView(await invoke(IPC.localProjectsCreate, parseLocalProjectName(name), format)) as LocalProjectManifest,
  renameLocalProject: async (projectId, name) =>
    parseLocalProjectView(
      await invoke(IPC.localProjectsRename, parseLocalProjectId(projectId), parseLocalProjectName(name)),
    ) as LocalProjectManifest,
  getLocalProject: async (projectId) =>
    parseLocalProjectView(await invoke(IPC.localProjectsGet, parseLocalProjectId(projectId))) as LocalProjectManifest,
  getLocalProjectContent: async (projectId) =>
    parseLocalProjectContentView(await invoke(IPC.localProjectContentGet, parseLocalProjectId(projectId))) as LocalProjectContentView,
  importLocalProjectMedia: async (projectId) =>
    invoke(IPC.localProjectMediaImport, parseLocalProjectId(projectId)) as Promise<LocalMediaAsset[]>,
  addLocalSound: async (projectId, soundId) =>
    invoke(IPC.localProjectSoundAdd, parseLocalProjectId(projectId), soundId) as Promise<LocalMediaAsset>,
  readMusic: (id) => invoke(IPC.musicRead, id) as Promise<Uint8Array<ArrayBuffer>>,
  addLocalRecording: async (projectId, recording) =>
    invoke(IPC.localProjectRecordingAdd, parseLocalProjectId(projectId), recording) as Promise<LocalMediaAsset>,
  addLocalClip: async (projectId, payload) =>
    parseLocalAddClipResult(
      await invoke(IPC.localProjectAddClip, parseLocalProjectId(projectId), parseAddClipInput(payload)),
    ) as LocalAddClipResultView,
  moveLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectMoveClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'MoveClip')),
    ) as LocalProjectContentView,
  trimLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectTrimClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'TrimClip')),
    ) as LocalProjectContentView,
  splitLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectSplitClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SplitClip')),
    ) as LocalProjectContentView,
  removeLocalClip: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectRemoveClip, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveClip')),
    ) as LocalProjectContentView,
  undoLocalEdit: async (projectId) =>
    parseLocalProjectContentView(await invoke(IPC.localProjectUndo, parseLocalProjectId(projectId))) as LocalProjectContentView,
  redoLocalEdit: async (projectId) =>
    parseLocalProjectContentView(await invoke(IPC.localProjectRedo, parseLocalProjectId(projectId))) as LocalProjectContentView,
  getLocalProjectHistory: async (projectId) =>
    parseLocalHistoryView(await invoke(IPC.localProjectHistoryGet, parseLocalProjectId(projectId))) as LocalHistoryView,
  checkpointLocalProject: async (projectId) =>
    parseLocalCheckpointResult(await invoke(IPC.localProjectCheckpoint, parseLocalProjectId(projectId))),
  relinkLocalProjectMedia: async (projectId, assetId) =>
    invoke(IPC.localProjectMediaRelink, parseLocalProjectId(projectId), parseLocalAssetId(assetId)) as Promise<LocalRelinkResultView>,
  confirmLocalProjectRelink: async (projectId, assetId, confirmed) =>
    invoke(
      IPC.localProjectMediaRelinkConfirm,
      parseLocalProjectId(projectId),
      parseLocalAssetId(assetId),
      parseConfirmFlag(confirmed),
    ) as Promise<LocalMediaAsset | null>,
  addLocalTrack: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectAddTrack, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'AddTrack')),
    ) as LocalProjectContentView,
  renameLocalTrack: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectRenameTrack, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RenameTrack')),
    ) as LocalProjectContentView,
  reorderLocalTracks: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectReorderTracks, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'ReorderTracks')),
    ) as LocalProjectContentView,
  removeLocalTrack: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectRemoveTrack, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveTrack')),
    ) as LocalProjectContentView,
  linkLocalClips: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectLinkClips, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'LinkClips')),
    ) as LocalProjectContentView,
  unlinkLocalClips: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectUnlinkClips, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'UnlinkClips')),
    ) as LocalProjectContentView,
  repairLocalLinks: async (projectId) =>
    parseLocalProjectContentView(await invoke(IPC.localProjectRepairLinks, parseLocalProjectId(projectId))) as LocalProjectContentView,
  setLocalClipEffects: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectSetClipEffects, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetClipEffects')),
    ) as LocalProjectContentView,
  setLocalTrackState: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectSetTrackState, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetTrackState')),
    ) as LocalProjectContentView,
  setLocalVisuals: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectSetVisuals, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetVisuals')),
    ) as LocalProjectContentView,
  setLocalFrame: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectSetFrame, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetFrame')),
    ) as LocalProjectContentView,
  applyLocalEditBatch: async (projectId, payload) =>
    parseLocalProjectContentView(
      await invoke(IPC.localProjectApplyBatch, parseLocalProjectId(projectId), parseLocalEditInput(payload, 'ApplyEditBatch')),
    ) as LocalProjectContentView,
  getLocalDirectorStatus: () => invoke(IPC.localDirectorStatus) as Promise<LocalDirectorStatus>,
  cancelLocalEditAgent: (projectId) => invoke(IPC.localEditCancel, projectId) as Promise<void>,
  getLocalWaveform: (projectId, assetId) =>
    invoke(IPC.localMediaWaveform, projectId, assetId) as Promise<LocalWaveformView | null>,
  retimeLocalMedia: (projectId, input) => invoke(IPC.localMediaRetime, projectId, input) as Promise<LocalMediaAsset>,
  cleanLocalSound: (projectId, assetId, settings) => invoke(IPC.localMediaClean, projectId, assetId, settings) as Promise<LocalMediaAsset>,
  measureLocalSound: (projectId, parts) => invoke(IPC.localMediaMeasure, projectId, parts) as ReturnType<DesktopBridge['measureLocalSound']>,
  matchLocalSound: (projectId, assetId, otherId, near) => invoke(IPC.localMediaMatch, projectId, assetId, otherId, near) as Promise<number | null>,
  findLocalPauses: (projectId, assetId) => invoke(IPC.localMediaPauses, projectId, assetId) as ReturnType<DesktopBridge['findLocalPauses']>,
  smoothCopies: (projectId, on) => invoke(IPC.localMediaCopies, projectId, on) as ReturnType<DesktopBridge['smoothCopies']>,
  findLocalBeats: (projectId, assetId) =>
    invoke(IPC.localMediaBeats, projectId, assetId) as Promise<{ times: number[]; perMinute: number } | null>,
};

contextBridge.exposeInMainWorld('acp', bridge);
