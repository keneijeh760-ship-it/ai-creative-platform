import type { RecordingPart, RecordingRole } from '../../../media-local/src/recording';
import type { LocalMediaAsset } from '../platform';

export type { RecordingPart, RecordingRole };

/** Something on the computer that can be recorded. The host decides what `id` means. */
export interface ScreenChoice {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  /** A small picture of it, as a data address. */
  picture: string;
}

export interface UnfinishedTake {
  id: string;
  startedAt: string;
  roles: RecordingRole[];
}

export interface SavedPart {
  role: RecordingRole;
  asset: LocalMediaAsset;
}

/**
 * Keeps camera and screen recordings. Every piece is written as soon as it exists, so that what was recorded is still
 * there after the app closed or the disk filled up. Nothing leaves this device.
 */
export interface RecordingApi {
  /** Why recording cannot work here, in words for the person using it. Null when it can. */
  problem(): Promise<string | null>;
  /** Only in hosts without a picker of their own. */
  screens?(): Promise<ScreenChoice[]>;
  /** The next request for the screen gets this one, and no other. */
  chooseScreen?(id: string, withSound: boolean): Promise<void>;
  /** Whether the host can record what the computer plays. `ask` means that the browser decides together with the person. */
  readonly systemSound: 'yes' | 'ask' | 'no';
  begin(projectId: string, takeId: string, parts: RecordingPart[]): Promise<void>;
  append(projectId: string, takeId: string, role: RecordingRole, data: Uint8Array<ArrayBuffer>): Promise<void>;
  /** An address that plays the raw recording. */
  preview(projectId: string, takeId: string, role: RecordingRole): Promise<string>;
  /** Makes the media of the project. Until this succeeds the take is kept and can be finished again. */
  finish(projectId: string, takeId: string): Promise<SavedPart[]>;
  /** Of the take that is being finished, from 0 to 100. */
  progress(takeId: string): Promise<number>;
  discard(projectId: string, takeId: string): Promise<void>;
  /** Takes that were neither kept nor thrown away. */
  unfinished(projectId: string): Promise<UnfinishedTake[]>;
}
