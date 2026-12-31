import type { Beats } from '../../../../packages/media-local/src/beats';
import type { Loudness } from '../../../../packages/media-local/src/loudness';
import type { Retiming } from '../../../../packages/media-local/src/speed-curve';
import type { SoundSettings } from '../../../../packages/media-local/src/voice';
import type { ExportOptions } from '../../../../packages/media-local/src/export-options';
import type { FrameShapeId } from '../../../../packages/media-local/src/frame-layout';
import type { AudioAnalysis } from './silence';
import type { RenderPlan } from './render-plan';

export interface MediaFacts {
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  frameRate: string | null;
  codec: string | null;
  hasAudio: boolean;
}

export interface FrameSamples {
  times: number[];
  pictures: Blob[];
}

export interface RenderOutput {
  file: string;
  bytes: number;
}

export type Task =
  | { type: 'probe'; file: File; kind: MediaFacts['kind'] }
  /** Hashes the file and, with a target, copies it into this browser's private storage in the same pass. */
  | { type: 'store'; file: File; target: { folder: string; name: string } | null }
  | { type: 'frames'; file: File; durationSeconds: number }
  | { type: 'analyse'; file: File; quietDb?: number }
  | { type: 'beats'; file: File }
  | { type: 'clean'; file: File; settings: SoundSettings }
  /** Turns what the browser recorded into an ordinary file. */
  | { type: 'recording'; file: File; shape: FrameShapeId | null; sound: boolean; target: { folder: string; name: string } }
  /** A piece of a file along a speed curve, or backwards, as a file of its own. A sound alone comes back as a WAV. */
  | { type: 'retime'; file: File; soundFrom: File | null; retiming: Retiming; fps: number; target: { folder: string; name: string } }
  /** A smaller copy for the preview, with the longest side as given. */
  | { type: 'shrink'; file: File; edge: number; target: { folder: string; name: string } }
  | { type: 'match'; file: File; other: File; near: number }
  | { type: 'measure'; file: File; parts: { from: number; seconds: number }[] }
  | {
      type: 'render';
      plan: RenderPlan;
      options: Pick<ExportOptions, 'kind' | 'quality'>;
      files: Record<string, { file: File; kind: MediaFacts['kind'] }>;
      target: { folder: string; name: string };
    }
  | { type: 'still'; plan: RenderPlan; files: Record<string, { file: File; kind: MediaFacts['kind'] }>; frame: number; format: 'png' | 'jpg' };

export interface TaskResults {
  probe: MediaFacts;
  store: { sha256: string };
  frames: FrameSamples;
  analyse: AudioAnalysis | null;
  beats: Beats | null;
  /** A WAV with the better sound, or null when the file has no sound. */
  clean: Blob | null;
  recording: void;
  retime: { extension: 'mp4' | 'wav' };
  shrink: void;
  match: number | null;
  measure: (Loudness | null)[];
  render: RenderOutput;
  still: Blob;
}

export type WorkerReply =
  | { type: 'progress'; percent: number }
  | { type: 'done'; result: unknown }
  | { type: 'failed'; name: string; message: string };
