import type { CompositionView, MediaIndex, TimelineEditAction } from '@acp/contracts';

/** Shape of `window.acp`, the only API the renderer gets from the preload script. */

export type LocalMediaKind = 'VIDEO' | 'AUDIO' | 'IMAGE';

/** Spike: media that stays on device (never uploaded via CreateUploadIntent). */
export interface LocalMediaAsset {
  id: string;
  projectId: string;
  locality: 'LOCAL_ONLY';
  fileName: string;
  bindingStatus: 'available' | 'missing';
  mimeType: string;
  kind: LocalMediaKind;
  sizeBytes: number;
  sha256: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  frameRate: string | null;
  codec: string | null;
  previewUrl: string;
  probedAt: string;
  indexStatus: 'idle' | 'indexing' | 'ready' | 'error';
  indexError?: string | null;
}

export interface LocalMediaIndexView {
  version: 1;
  assetId: string;
  durationSeconds: number;
  silenceRanges: { startSeconds: number; endSeconds: number }[];
  keepRanges: { startSeconds: number; endSeconds: number }[];
  frameCount: number;
  framePreviewUrls: string[];
  indexedAt: string;
  isMockTranscript: boolean;
  portableIndex: MediaIndex;
}

export interface LocalEditProposalView {
  id: string;
  agentRunId?: string;
  isMock: boolean;
  provider: string;
  modelKey: string;
  directorMode: 'mock' | 'vision';
  fallbackReason: string | null;
  inspectCalls: number;
  inspectedFrames: number;
  egressBytes: number;
  instruction: string;
  rationaleSummary: string;
  toolTrace: { tool: string; detail: string }[];
  actions: TimelineEditAction[];
  createdAt: string;
  previewUrl: string | null;
}

export interface LocalRenderJobView {
  id: string;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
  progress: number;
  previewUrl: string | null;
  error: string | null;
}

export interface DesktopConfig {
  apiBaseUrl: string;
  appVersion: string;
  persistsSession: boolean;
}

export interface DesktopBridge {
  readonly config: DesktopConfig;
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
  saveFile(url: string, suggestedName: string): Promise<{ saved: boolean; path: string | null }>;
  importLocalMedia(projectId: string): Promise<LocalMediaAsset[]>;
  listLocalMedia(projectId: string): Promise<LocalMediaAsset[]>;
  relinkLocalMedia(projectId: string, assetId: string): Promise<LocalMediaAsset | null>;
  indexLocalMedia(projectId: string, localAssetId: string): Promise<LocalMediaIndexView>;
  getLocalMediaIndex(localAssetId: string): Promise<LocalMediaIndexView | null>;
  runLocalEditAgent(
    projectId: string,
    instruction: string,
    range?: {
      playheadSeconds: number;
      selectionStartSeconds?: number;
      selectionEndSeconds?: number;
      selectedClipId?: string | null;
    } | null,
  ): Promise<LocalEditProposalView>;
  compileLocalPreview(projectId: string, proposalId: string): Promise<{ previewUrl: string }>;
  exportLocalPreview(projectId: string, proposalId: string): Promise<{ saved: boolean; path: string | null }>;
  renderLocalComposition(projectId: string, revision: number, composition: CompositionView): Promise<LocalRenderJobView>;
  getLocalRenderJob(jobId: string): Promise<LocalRenderJobView | null>;
  cancelLocalRender(jobId: string): Promise<void>;
  exportLocalRender(jobId: string): Promise<{ saved: boolean; path: string | null }>;
}

export const IPC = {
  getConfig: 'acp:get-config',
  sessionGet: 'acp:session:get',
  sessionSet: 'acp:session:set',
  sessionClear: 'acp:session:clear',
  saveFile: 'acp:save-file',
  localMediaImport: 'acp:local-media:import',
  localMediaList: 'acp:local-media:list',
  localMediaRelink: 'acp:local-media:relink',
  localMediaIndex: 'acp:local-media:index',
  localMediaGetIndex: 'acp:local-media:get-index',
  localEditAgent: 'acp:local-edit:agent',
  localEditCompile: 'acp:local-edit:compile',
  localEditExport: 'acp:local-edit:export',
  localRenderStart: 'acp:local-render:start',
  localRenderGet: 'acp:local-render:get',
  localRenderCancel: 'acp:local-render:cancel',
  localRenderExport: 'acp:local-render:export',
} as const;
