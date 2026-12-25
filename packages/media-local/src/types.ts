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
  indexedAt: string;
  /** Always labelled when heuristics are mock/stub quality. */
  isMockTranscript: boolean;
}

export type LocalEditAction =
  | { type: 'KeepSegment'; localAssetId: string; inSeconds: number; outSeconds: number; label?: string }
  | { type: 'InsertBroll'; localAssetId: string; inSeconds: number; outSeconds: number; atTimelineSeconds: number }
  | { type: 'OrderClips'; localAssetIds: string[] };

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
  }>;
  compositionSummary: string;
}

export type { EditRangeContext } from './edit-range';
