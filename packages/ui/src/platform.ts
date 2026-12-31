import type { ClipEffects, ClipRetimed, CompositionView, LocalCut, MediaIndex, RationalTime, TextTitle, TimelineMarker, LocalTimelineEditAction } from '@acp/contracts';
import type { Loudness } from '../../media-local/src/loudness';
import type { SoundPart, SoundSettings } from '../../media-local/src/voice';
import type { Retiming } from '../../media-local/src/speed-curve';
import type { Beats } from '../../media-local/src/beats';
import type { ExportOptions } from '../../media-local/src/export-options';
import type { AgentApi } from './agent/types';
import type { CaptionApi } from './editor/captionTypes';
import type { CutoutApi } from './editor/cutoutTypes';
import type { RecordingApi } from './record/types';
import type { AppInfoApi, SpeechSetupApi, SplitApi } from './setup/types';
import type { LicenceApi } from './licence/types';
import type { PostingApi } from './posting/types';
import type { ProjectToolsApi } from './project/types';
import type { ProjectFormat } from '../../media-local/src/project-format';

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
  linkGroups?: Array<{ id: string; clipIds: string[] }>;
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

/** Where a host keeps local projects, for sentences such as "Saved on this computer". */
export function storagePlace(platform: Pick<PlatformAdapter, 'kind'>): string {
  return platform.kind === 'web' ? 'in this browser' : 'on this computer';
}

/** A new speed of a clip and the clips linked to it, a copy with a speed of its own in its place (`copyId`, or null for the file it was made from), or a held frame put in at a moment of the timeline. */
export type ClipTiming = { clipId: string; speed: number } | { clipId: string; copyId: string; retimed: ClipRetimed } | { clipId: string; copyId: null } | { clipId: string; freezeAtSeconds: number; seconds: number };
export interface RetimeInput {
  assetId: string;
  /** Plays the sound of this file instead, such as a cleaned copy. */
  soundAssetId?: string;
  retiming: Retiming;
  frameRate: RationalTime;
}
/** Small copies of large videos that only the preview plays: where each one is, by media id, and how many are still to come. */
export interface SmoothCopies {
  ready: Record<string, string>;
  waiting: number;
}
/** The clips that a filled-in template puts on the main track, and its music. `replace` takes off what was there. */
export interface TimelineFill {
  replace: boolean;
  clips: { assetId: string; trackKind: 'VIDEO' | 'AUDIO'; start: RationalTime; duration: RationalTime; inPoint: RationalTime; effects: ClipEffects | null }[];
}

export interface PlatformAdapter {
  readonly kind: 'desktop' | 'web';
  readonly apiBaseUrl: string;
  readonly appVersion: string;
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
  readonly persistsSession: boolean;
  /** Only hosts that can run agents next to the user's files have this. */
  readonly agents?: AgentApi;
  readonly captions?: CaptionApi;
  /** Reads the pictures and keeps the masks of people that are cut out. */
  readonly cutouts?: CutoutApi;
  /** Camera and screen recording. */
  readonly recording?: RecordingApi;
  /** Only hosts that can download and run the speech program have this. */
  readonly speech?: SpeechSetupApi;
  /** Only hosts that have to fetch what separates voice and music have this. */
  readonly splitting?: SplitApi;
  /** Crash reports and licences of an installed app. */
  readonly appInfo?: AppInfoApi;
  /** Only hosts that can use a paid plan have this. */
  readonly licence?: LicenceApi;
  /** Only the Windows app can send a finished video to an account of the user. */
  readonly posting?: PostingApi;
  /** Copies and versions of a project, pictures of a moment, and the looks and brand of the user. */
  readonly projectTools?: ProjectToolsApi;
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
  renderLocalComposition?(projectId: string, revision: number, composition: CompositionView, options?: ExportOptions): Promise<LocalRenderJobView>;
  getLocalRenderJob?(jobId: string): Promise<LocalRenderJobView | null>;
  cancelLocalRender?(jobId: string): Promise<void>;
  exportLocalRender?(jobId: string): Promise<{ saved: boolean; path: string | null }>;
  listLocalProjects?(): Promise<LocalProjectList>;
  createLocalProject?(name: string, format?: ProjectFormat): Promise<LocalProjectManifest>;
  renameLocalProject?(projectId: string, name: string): Promise<LocalProjectManifest>;
  getLocalProject?(projectId: string): Promise<LocalProjectManifest>;
  /** Removes the project and its copies of media for good. Hosts that keep originals in place may leave it out. */
  deleteLocalProject?(projectId: string): Promise<void>;
  getLocalProjectContent?(projectId: string): Promise<LocalProjectContentView>;
  importLocalProjectMedia?(projectId: string): Promise<LocalMediaAsset[]>;
  /** Puts a sound or, by its `stickerKey`, a sticker that ships with the app among the media of a project. Adding it again gives the same item. */
  addLocalSound?(projectId: string, soundId: string): Promise<LocalMediaAsset>;
  /** A page that says who made the music. The desktop app has it in its notices file. */
  musicLicences?: string;
  /** The file of a music track that comes with the app, to listen to it before it is added. */
  loadMusic?(id: string): Promise<Blob>;
  /** Keeps sound made in the editor, such as a voiceover, as media of the project. `data` is a WAV file. */
  addLocalRecording?(projectId: string, recording: { name: string; data: Uint8Array<ArrayBuffer> }): Promise<LocalMediaAsset>;
  addLocalClip?(
    projectId: string,
    payload: {
      assetId: string;
      trackKind?: 'VIDEO' | 'AUDIO';
      /** Place on this exact track; it must match `trackKind`. */
      trackId?: string;
      start?: { numerator: number; denominator: number };
      duration?: { numerator: number; denominator: number };
      inPoint?: { numerator: number; denominator: number };
      outPoint?: { numerator: number; denominator: number };
      effects?: ClipEffects;
    },
  ): Promise<LocalAddClipResultView>;
  moveLocalClip?(projectId: string, payload: { clipId: string; start: { numerator: number; denominator: number }; trackId?: string }): Promise<LocalProjectContentView>;
  trimLocalClip?(
    projectId: string,
    payload: {
      clipId: string;
      start?: { numerator: number; denominator: number };
      duration?: { numerator: number; denominator: number };
      inPoint?: { numerator: number; denominator: number };
      outPoint?: { numerator: number; denominator: number } | null;
    },
  ): Promise<LocalProjectContentView>;
  splitLocalClip?(projectId: string, payload: { clipId: string; at: { numerator: number; denominator: number } }): Promise<LocalProjectContentView>;
  removeLocalClip?(projectId: string, payload: { clipId: string }): Promise<LocalProjectContentView>;
  undoLocalEdit?(projectId: string): Promise<LocalProjectContentView>;
  redoLocalEdit?(projectId: string): Promise<LocalProjectContentView>;
  getLocalProjectHistory?(projectId: string): Promise<LocalHistoryView>;
  checkpointLocalProject?(projectId: string): Promise<{ id: string; contentRevision: number }>;
  relinkLocalProjectMedia?(projectId: string, assetId: string): Promise<
    | { status: 'canceled' }
    | { status: 'relinked'; asset: LocalMediaAsset }
    | { status: 'needs_confirmation'; fileName: string; reason: string }
  >;
  confirmLocalProjectRelink?(projectId: string, assetId: string, confirmed: boolean): Promise<LocalMediaAsset | null>;
  addLocalTrack?(projectId: string, payload: { kind: 'VIDEO' | 'AUDIO'; name?: string; role?: 'SFX' }): Promise<LocalProjectContentView>;
  renameLocalTrack?(projectId: string, payload: { trackId: string; name: string }): Promise<LocalProjectContentView>;
  reorderLocalTracks?(projectId: string, payload: { trackIds: string[] }): Promise<LocalProjectContentView>;
  removeLocalTrack?(projectId: string, payload: { trackId: string; relocateToTrackId?: string }): Promise<LocalProjectContentView>;
  linkLocalClips?(projectId: string, payload: { clipIds: string[] }): Promise<LocalProjectContentView>;
  unlinkLocalClips?(projectId: string, payload: { clipIds?: string[]; groupId?: string }): Promise<LocalProjectContentView>;
  repairLocalLinks?(projectId: string): Promise<LocalProjectContentView>;
  getLocalDirectorStatus?(): Promise<LocalDirectorStatus>;
  /** Aborts the in-flight director run for this project; that run rejects with "Edit request cancelled". */
  cancelLocalEditAgent?(projectId: string): Promise<void>;
  /** Null when the source has no audio stream. */
  getLocalWaveform?(projectId: string, assetId: string): Promise<LocalWaveformView | null>;
  /** Makes a better copy of the sound of a file and keeps it as media of the project. */
  cleanLocalSound?(projectId: string, assetId: string, settings: SoundSettings): Promise<LocalMediaAsset>;
  /** Plays a piece of a file along a speed curve, or backwards, and keeps that as media of the project. */
  retimeLocalMedia?(projectId: string, input: RetimeInput): Promise<LocalMediaAsset>;
  /** How loud parts of files are, in the order they were asked for. Null for a file without sound. */
  measureLocalSound?(projectId: string, parts: SoundPart[]): Promise<(Loudness | null)[]>;
  /** Where one recording starts in another, in seconds, by their sound. `near` is the second of the first one that has to fit best. Null when they did not hear the same. */
  matchLocalSound?(projectId: string, assetId: string, otherId: string, near: number): Promise<number | null>;
  /** The quiet moments in the sound of a file. The export uses the same ones. */
  findLocalPauses?(projectId: string, assetId: string): Promise<{ startSeconds: number; endSeconds: number }[]>;
  /** Asking with `on` also starts to make the copies that are missing. Without it, that stops. */
  smoothCopies?(projectId: string, on: boolean): Promise<SmoothCopies>;
  /** The beat of the music in a file. Null when it has no steady one. */
  findLocalBeats?(projectId: string, assetId: string): Promise<Beats | null>;
  setLocalClipEffects?(projectId: string, payload: { clipId: string; effects: ClipEffects | null }): Promise<LocalProjectContentView>;
  setLocalTrackState?(projectId: string, payload: { trackId: string; muted?: boolean; locked?: boolean }): Promise<LocalProjectContentView>;
  /** The text on the video, or the effects of several clips, as one undo step. */
  setLocalVisuals?(projectId: string, payload: { baseRevision: number; titles?: TextTitle[]; clips?: { clipId: string; effects: ClipEffects | null }[]; timing?: ClipTiming; fill?: TimelineFill; markers?: TimelineMarker[]; cut?: LocalCut }): Promise<LocalProjectContentView>;
  /** Shape, size and frame rate of the video, and how every clip fills it, as one undo step. */
  setLocalFrame?(projectId: string, payload: ProjectFormat & { baseRevision: number; framing?: 'fit' | 'fill' }): Promise<LocalProjectContentView>;
  /** All-or-nothing: one journal entry, one undo. Rejects when `baseRevision` is stale or an action is unsupported. */
  applyLocalEditBatch?(projectId: string, payload: { baseRevision: number; actions: LocalTimelineEditAction[] }): Promise<LocalProjectContentView>;
}
