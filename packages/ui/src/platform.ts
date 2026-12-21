import type { CompositionView, MediaIndex, TimelineEditAction } from '@acp/contracts';

/**
 * Everything the shared UI needs from its host. The Electron app implements this over its preload bridge;
 * a future Next.js client would implement it with browser APIs (httpOnly cookie refresh, anchor downloads).
 */

export type LocalMediaKind = 'VIDEO' | 'AUDIO' | 'IMAGE';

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
  indexStatus?: 'idle' | 'indexing' | 'ready' | 'error';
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

export interface PlatformAdapter {
  readonly kind: 'desktop' | 'web';
  readonly apiBaseUrl: string;
  readonly appVersion: string;
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
  readonly persistsSession: boolean;
  saveFile(url: string, suggestedName: string): Promise<{ saved: boolean; path: string | null }>;
  importLocalMedia?(projectId: string): Promise<LocalMediaAsset[]>;
  listLocalMedia?(projectId: string): Promise<LocalMediaAsset[]>;
  relinkLocalMedia?(projectId: string, assetId: string): Promise<LocalMediaAsset | null>;
  indexLocalMedia?(projectId: string, localAssetId: string): Promise<LocalMediaIndexView>;
  getLocalMediaIndex?(localAssetId: string): Promise<LocalMediaIndexView | null>;
  runLocalEditAgent?(
    projectId: string,
    instruction: string,
    range?: {
      playheadSeconds: number;
      selectionStartSeconds?: number;
      selectionEndSeconds?: number;
      selectedClipId?: string | null;
    } | null,
  ): Promise<LocalEditProposalView>;
  compileLocalPreview?(projectId: string, proposalId: string): Promise<{ previewUrl: string }>;
  exportLocalPreview?(projectId: string, proposalId: string): Promise<{ saved: boolean; path: string | null }>;
  renderLocalComposition?(projectId: string, revision: number, composition: CompositionView): Promise<LocalRenderJobView>;
  getLocalRenderJob?(jobId: string): Promise<LocalRenderJobView | null>;
  cancelLocalRender?(jobId: string): Promise<void>;
  exportLocalRender?(jobId: string): Promise<{ saved: boolean; path: string | null }>;
}
