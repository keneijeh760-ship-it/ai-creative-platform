import type { TextLook } from './frame-layout';
import type { Graphic } from './graphics';
import type { LookSettings } from './visual-effects';

export type LocalMediaKind = 'VIDEO' | 'AUDIO' | 'IMAGE';

export interface SilenceRange {
  startSeconds: number;
  endSeconds: number;
}

export interface MediaFrameSample {
  timeSeconds: number;
  absolutePath: string;
}

export interface MediaIndex {
  version: 1;
  assetId: string;
  absolutePath: string;
  durationSeconds: number;
  width: number | null;
  height: number | null;
  frameRate: string | null;
  codec: string | null;
  silenceRanges: SilenceRange[];
  /** Speech-ish segments after silence pruning (deterministic heuristic). */
  keepRanges: SilenceRange[];
  frames: MediaFrameSample[];
  /** Absent in indexes written before this was recorded. */
  hasAudio?: boolean;
  indexedAt: string;
  /** Always labelled when heuristics are mock/stub quality. */
  isMockTranscript: boolean;
}

/** Media vocabulary: used to build an edit from sources when no timeline is known (cloud projects, evals). */
export type MediaEditAction =
  | { type: 'KeepSegment'; localAssetId: string; inSeconds: number; outSeconds: number; label?: string }
  | { type: 'InsertBroll'; localAssetId: string; inSeconds: number; outSeconds: number; atTimelineSeconds: number }
  | { type: 'OrderClips'; localAssetIds: string[] };

/** Timeline vocabulary: mirrors TimelineEditAction in @acp/contracts, with times in seconds. */
export type TimelineAction =
  | { type: 'AddClip'; assetId: string; trackKind: 'VIDEO' | 'AUDIO'; trackRole?: LocalTrackRole; startSeconds: number; durationSeconds?: number }
  | {
      type: 'InsertClipSegment';
      assetId: string;
      trackKind: 'VIDEO' | 'AUDIO';
      trackRole?: LocalTrackRole;
      startSeconds: number;
      inSeconds: number;
      outSeconds: number;
      label?: string;
    }
  /** A new in point moves the head and leaves the clip's start where it is. */
  | { type: 'TrimClip'; clipId: string; inSeconds?: number; durationSeconds: number }
  | { type: 'MoveClip'; clipId: string; startSeconds: number }
  | { type: 'RemoveClip'; clipId: string }
  | { type: 'SplitClip'; clipId: string; atSeconds: number }
  /** Lists every clip on the track; they are packed end to end from zero. */
  | { type: 'ReorderClips'; trackId: string; clipIds: string[] }
  | { type: 'RippleDeleteRange'; trackId: string; startSeconds: number; durationSeconds: number }
  | { type: 'ApplyPrimitive'; name: 'punch_in'; clipId: string; params: { scale: number; x: number; y: number } }
  | { type: 'ApplyPrimitive'; name: 'color'; clipId: string; params: { brightness: number; contrast: number; saturation: number } }
  | { type: 'ApplyPrimitive'; name: 'duck'; clipId: string; params: { gainDb: number } }
  /** What is left out stays as it is, and null takes it away. */
  | { type: 'SetEffects'; clipId: string; effects: EffectsPatch }
  /** 1 is normal, 0.5 half as fast. What comes after the clip moves along. */
  | { type: 'SetSpeed'; clipId: string; speed: number }
  | { type: 'InsertOnTop'; assetId: string; startSeconds: number; inSeconds: number; outSeconds: number; layout: PictureLayout; silent?: boolean }
  | { type: 'AddText'; startSeconds: number; durationSeconds: number; text: string; style?: TextLook; graphic?: Graphic }
  | { type: 'RemoveText'; textId: string }
  | { type: 'AddSound'; soundId: string; startSeconds: number };

export interface PictureLayout {
  x: number;
  y: number;
  scale: number;
  rotation?: number;
  opacity?: number;
  flipX?: boolean;
  flipY?: boolean;
}

export interface ClipLookSummary {
  look?: LookSettings;
  transitionIn?: { id: string; seconds: number };
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  motion?: string;
  videoEffects?: { id: string; amount: number }[];
  layout?: PictureLayout;
}
export type EffectsPatch = { [K in keyof ClipLookSummary]?: ClipLookSummary[K] | null };

export type LocalEditAction = MediaEditAction | TimelineAction;

export type LocalTrackRole = 'PRIMARY_VIDEO' | 'BROLL' | 'PRIMARY_AUDIO' | 'MUSIC' | 'SFX';

export interface TimelineClip {
  id: string;
  assetId: string;
  linkedClipId: string | null;
  startSeconds: number;
  durationSeconds: number;
  inPointSeconds: number;
  label: string | null;
  transform?: { scale: number; x: number; y: number } | null;
  color?: { brightness: number; contrast: number; saturation: number } | null;
  /** Seconds of the source in one second of the timeline. 1 when left out, and 0 for a held frame. */
  speed?: number;
  /** Filter, transition and the like. Left out when the clip has none. */
  effects?: ClipLookSummary;
}

export interface TimelineTrack {
  id: string;
  kind: 'VIDEO' | 'AUDIO';
  role: LocalTrackRole;
  name: string;
  sortIndex: number;
  muted: boolean;
  locked: boolean;
  clips: TimelineClip[];
}

/** The project as it is now, in composition track order. */
export interface TimelineSummary {
  frameRate: number;
  tracks: TimelineTrack[];
  /** Left out when there is no text on the video. */
  texts?: { id: string; startSeconds: number; durationSeconds: number; text: string }[];
}

export interface LocalEditProposal {
  id: string;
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
  actions: LocalEditAction[];
  createdAt: string;
}

export interface ProjectMediaMap {
  assets: Array<{
    id: string;
    fileName: string;
    kind: LocalMediaKind;
    index: MediaIndex | null;
    /** Known even when the asset has not been indexed. Null for stills. */
    durationSeconds?: number | null;
  }>;
  compositionSummary: string;
  /** When present, edits are planned against these clips instead of being built from scratch. */
  timeline?: TimelineSummary | null;
}

export type { EditRangeContext } from './edit-range';
