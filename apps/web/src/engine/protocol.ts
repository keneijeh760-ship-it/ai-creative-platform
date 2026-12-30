import type { Beats } from '../../../../packages/media-local/src/beats';
import type { ExportOptions } from '../../../../packages/media-local/src/export-options';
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
  | { type: 'analyse'; file: File }
  | { type: 'beats'; file: File }
  | { type: 'clean'; file: File }
  | {
      type: 'render';
      plan: RenderPlan;
      options: Pick<ExportOptions, 'kind' | 'quality'>;
      files: Record<string, { file: File; kind: MediaFacts['kind'] }>;
      target: { folder: string; name: string };
    };

export interface TaskResults {
  probe: MediaFacts;
  store: { sha256: string };
  frames: FrameSamples;
  analyse: AudioAnalysis | null;
  beats: Beats | null;
  /** A WAV without steady noise, or null when the file has no sound. */
  clean: Blob | null;
  render: RenderOutput;
}

export type WorkerReply =
  | { type: 'progress'; percent: number }
  | { type: 'done'; result: unknown }
  | { type: 'failed'; name: string; message: string };
