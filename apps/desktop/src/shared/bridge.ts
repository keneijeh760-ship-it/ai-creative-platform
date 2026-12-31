import type { ClipEffects, CompositionView, LocalCut, MediaIndex, TextTitle, TimelineMarker, LocalTimelineEditAction } from '@acp/contracts';
import type { ExportOptions, Loudness, ProjectFormat, SoundPart, SoundSettings } from '@acp/media-local';
import type { AgentApi, AppInfoApi, CaptionApi, CaptionSpeechApi, ClipTiming, CutoutApi, LicenceApi, PostingApi, ProjectToolsApi, RecordingApi, RetimeInput, SmoothCopies, SpeechSetupApi, SplitApi, TimelineFill } from '@acp/ui';

/** Shape of `window.acp`, the only API the renderer gets from the preload script. */

export type LocalMediaKind = 'VIDEO' | 'AUDIO' | 'IMAGE';

/** Spike: media that stays on device (never uploaded via CreateUploadIntent). */
export interface LocalMediaAsset {
  id: string;
  projectId: string;
  locality: 'LOCAL_ONLY';
  fileName: string;
  bindingStatus: 'available' | 'missing' | 'unreadable' | 'unsupported';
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
  actions: LocalTimelineEditAction[];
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

/** What the on-device director will really do. `mock` output must never be presented as AI. Never carries key material. */
export interface LocalDirectorStatus {
  mode: 'mock' | 'vision';
  modelKey: string;
  credentialsConfigured: boolean;
  fallbackToMock: boolean;
  /** Why the user's plan gives no AI now. Missing when there is nothing to say. */
  problem?: string;
}

/** Peak amplitudes (0..1) for drawing waveforms, evenly spaced over the whole source. */
export interface LocalWaveformView {
  assetId: string;
  durationSeconds: number;
  peaks: number[];
}

export interface LocalProjectManifest {
  schemaVersion: 1;
  projectId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalProjectIssue {
  projectId: string;
  reason: 'corrupt' | 'unsupported' | 'incomplete';
  message: string;
}

export interface LocalProjectList {
  projects: LocalProjectManifest[];
  issues: LocalProjectIssue[];
}

export interface LocalContentAssetView {
  id: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  fileName: string;
  mimeType: string;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface LocalProjectContentView {
  schemaVersion: 1;
  projectId: string;
  revision: number;
  composition: CompositionView;
  assets: LocalContentAssetView[];
  linkGroups: Array<{ id: string; clipIds: string[] }>;
}

export interface LocalAddClipResultView {
  content: LocalProjectContentView;
  clipId: string;
  revision: number;
}

export interface LocalHistoryView {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  revision: number;
  retentionPolicy: 'retain-all-committed-operations';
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
  renderLocalComposition(projectId: string, revision: number, composition: CompositionView, options?: ExportOptions): Promise<LocalRenderJobView>;
  getLocalRenderJob(jobId: string): Promise<LocalRenderJobView | null>;
  cancelLocalRender(jobId: string): Promise<void>;
  exportLocalRender(jobId: string): Promise<{ saved: boolean; path: string | null }>;
  listLocalProjects(): Promise<LocalProjectList>;
  createLocalProject(name: string, format?: ProjectFormat): Promise<LocalProjectManifest>;
  renameLocalProject(projectId: string, name: string): Promise<LocalProjectManifest>;
  getLocalProject(projectId: string): Promise<LocalProjectManifest>;
  getLocalProjectContent(projectId: string): Promise<LocalProjectContentView>;
  importLocalProjectMedia(projectId: string): Promise<LocalMediaAsset[]>;
  addLocalSound(projectId: string, soundId: string): Promise<LocalMediaAsset>;
  readMusic(id: string): Promise<Uint8Array<ArrayBuffer>>;
  addLocalRecording(projectId: string, recording: { name: string; data: Uint8Array }): Promise<LocalMediaAsset>;
  addLocalClip(projectId: string, payload: unknown): Promise<LocalAddClipResultView>;
  moveLocalClip(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  trimLocalClip(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  splitLocalClip(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  removeLocalClip(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  undoLocalEdit(projectId: string): Promise<LocalProjectContentView>;
  redoLocalEdit(projectId: string): Promise<LocalProjectContentView>;
  getLocalProjectHistory(projectId: string): Promise<LocalHistoryView>;
  checkpointLocalProject(projectId: string): Promise<{ id: string; contentRevision: number }>;
  relinkLocalProjectMedia(projectId: string, assetId: string): Promise<LocalRelinkResultView>;
  confirmLocalProjectRelink(projectId: string, assetId: string, confirmed: boolean): Promise<LocalMediaAsset | null>;
  addLocalTrack(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  renameLocalTrack(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  reorderLocalTracks(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  removeLocalTrack(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  linkLocalClips(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  unlinkLocalClips(projectId: string, payload: unknown): Promise<LocalProjectContentView>;
  repairLocalLinks(projectId: string): Promise<LocalProjectContentView>;
  getLocalDirectorStatus(): Promise<LocalDirectorStatus>;
  /** Agents run in the main process. This only shows them and answers their questions. */
  agents: AgentApi;
  captions: CaptionApi & { speech: CaptionSpeechApi };
  recording: RecordingApi;
  cutouts: CutoutApi;
  /** Null where the app has no speech program to offer. */
  speech: SpeechSetupApi | null;
  splitting: SplitApi;
  appInfo: AppInfoApi;
  /** The licence for AI. The key itself never comes back to the window. */
  licence: LicenceApi;
  /** Posting a finished video to an account of the user. */
  posting: PostingApi;
  projectTools: ProjectToolsApi;
  /** Aborts the in-flight director run for this project; that run rejects with "Edit request cancelled". */
  cancelLocalEditAgent(projectId: string): Promise<void>;
  /** Null when the source has no audio stream. */
  getLocalWaveform(projectId: string, assetId: string): Promise<LocalWaveformView | null>;
  cleanLocalSound(projectId: string, assetId: string, settings: SoundSettings): Promise<LocalMediaAsset>;
  retimeLocalMedia(projectId: string, input: RetimeInput): Promise<LocalMediaAsset>;
  measureLocalSound(projectId: string, parts: SoundPart[]): Promise<(Loudness | null)[]>;
  matchLocalSound(projectId: string, assetId: string, otherId: string, near: number): Promise<number | null>;
  findLocalPauses(projectId: string, assetId: string): Promise<{ startSeconds: number; endSeconds: number }[]>;
  smoothCopies(projectId: string, on: boolean): Promise<SmoothCopies>;
  findLocalBeats(projectId: string, assetId: string): Promise<{ times: number[]; perMinute: number } | null>;
  setLocalClipEffects(projectId: string, payload: { clipId: string; effects: ClipEffects | null }): Promise<LocalProjectContentView>;
  setLocalTrackState(projectId: string, payload: { trackId: string; muted?: boolean; locked?: boolean }): Promise<LocalProjectContentView>;
  /** The text on the video, or the effects of several clips, as one undo step. */
  setLocalVisuals(projectId: string, payload: { baseRevision: number; titles?: TextTitle[]; clips?: { clipId: string; effects: ClipEffects | null }[]; timing?: ClipTiming; fill?: TimelineFill; markers?: TimelineMarker[]; cut?: LocalCut }): Promise<LocalProjectContentView>;
  /** Shape, size and frame rate of the video, and how every clip fills it, as one undo step. */
  setLocalFrame(projectId: string, payload: ProjectFormat & { baseRevision: number; framing?: 'fit' | 'fill' }): Promise<LocalProjectContentView>;
  /** All-or-nothing: one journal entry, one undo. Rejects when `baseRevision` is stale or an action is unsupported. */
  applyLocalEditBatch(projectId: string, payload: { baseRevision: number; actions: LocalTimelineEditAction[] }): Promise<LocalProjectContentView>;
}

export type LocalRelinkResultView =
  | { status: 'canceled' }
  | { status: 'relinked'; asset: LocalMediaAsset }
  | { status: 'needs_confirmation'; fileName: string; reason: string };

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
  localProjectsList: 'acp:local-projects:list',
  localProjectsCreate: 'acp:local-projects:create',
  localProjectsRename: 'acp:local-projects:rename',
  localProjectsGet: 'acp:local-projects:get',
  localProjectContentGet: 'acp:local-projects:content-get',
  localProjectMediaImport: 'acp:local-projects:media-import',
  localProjectSoundAdd: 'acp:local-projects:sound-add',
  musicRead: 'acp:music:read',
  localProjectRecordingAdd: 'acp:local-projects:recording-add',
  localProjectAddClip: 'acp:local-projects:add-clip',
  localProjectMoveClip: 'acp:local-projects:move-clip',
  localProjectTrimClip: 'acp:local-projects:trim-clip',
  localProjectSplitClip: 'acp:local-projects:split-clip',
  localProjectRemoveClip: 'acp:local-projects:remove-clip',
  localProjectUndo: 'acp:local-projects:undo',
  localProjectRedo: 'acp:local-projects:redo',
  localProjectHistoryGet: 'acp:local-projects:history-get',
  localProjectCheckpoint: 'acp:local-projects:checkpoint',
  localProjectMediaRelink: 'acp:local-projects:media-relink',
  localProjectMediaRelinkConfirm: 'acp:local-projects:media-relink-confirm',
  localProjectAddTrack: 'acp:local-projects:add-track',
  localProjectRenameTrack: 'acp:local-projects:rename-track',
  localProjectReorderTracks: 'acp:local-projects:reorder-tracks',
  localProjectRemoveTrack: 'acp:local-projects:remove-track',
  localProjectLinkClips: 'acp:local-projects:link-clips',
  localProjectUnlinkClips: 'acp:local-projects:unlink-clips',
  localProjectRepairLinks: 'acp:local-projects:repair-links',
  localProjectSetClipEffects: 'acp:local-projects:set-clip-effects',
  localProjectSetTrackState: 'acp:local-projects:set-track-state',
  localProjectSetVisuals: 'acp:local-projects:set-visuals',
  localProjectSetFrame: 'acp:local-projects:set-frame',
  localProjectApplyBatch: 'acp:local-projects:apply-batch',
  localDirectorStatus: 'acp:local-edit:director-status',
  localEditCancel: 'acp:local-edit:cancel',
  localMediaWaveform: 'acp:local-media:waveform',
  localMediaClean: 'acp:local-media:clean',
  localMediaRetime: 'acp:local-media:retime',
  localMediaPauses: 'acp:local-media:pauses',
  localMediaMeasure: 'acp:local-media:measure',
  localMediaMatch: 'acp:local-media:match',
  localMediaBeats: 'acp:local-media:beats',
  localMediaCopies: 'acp:local-media:copies',
} as const;
