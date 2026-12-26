import type { CaptionPreset, ClipCaptions } from '@acp/contracts';
import type { LocalProjectContentView } from '../platform';

/** One run of making captions from speech. It works on files on this computer and changes the timeline once, at the end. */
export interface CaptionJobView {
  id: string;
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
  /** 0 to 100. */
  progress: number;
  /** The file being listened to. */
  fileName: string | null;
  /** What was added. Both are 0 when nothing is said in the clips. */
  captions: number;
  clips: number;
  error: string | null;
}

export interface CaptionJobInput {
  /** Null means every clip that has a picture. */
  clipIds: string[] | null;
  preset: CaptionPreset;
}

export interface CaptionSpeechApi {
  /** False until the speech program and its model are on this computer. */
  status(): Promise<{ ready: boolean }>;
  start(projectId: string, input: CaptionJobInput): Promise<CaptionJobView>;
  get(jobId: string): Promise<CaptionJobView | null>;
  cancel(jobId: string): Promise<void>;
  /** Writes down a short recording from the microphone (WebM). It is deleted right after. */
  hear(recording: Uint8Array): Promise<string>;
}

export interface CaptionApi {
  /** Only hosts that can listen to files have this. */
  speech?: CaptionSpeechApi;
  /** Replaces the captions of several clips as one undo step. */
  set(projectId: string, payload: { baseRevision: number; clips: { clipId: string; captions: ClipCaptions }[] }): Promise<LocalProjectContentView>;
  /** Asks where to put the file. */
  saveSrt(projectId: string, text: string): Promise<{ saved: boolean }>;
}
