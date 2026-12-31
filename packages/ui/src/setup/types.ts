/** Speech recognition files that the user can download from inside the app. */

export type SpeechPhase =
  /** Nothing is on the computer yet. */
  | 'missing'
  /** Part of the files is on the computer. The download can go on from there. */
  | 'paused'
  | 'downloading'
  /** Comparing the files with their known checksums and trying the program once. */
  | 'checking'
  /** The files are correct, but Windows lacks the Microsoft Visual C++ runtime that the program needs. */
  | 'needs-runtime'
  | 'ready';

export interface SpeechSource {
  name: string;
  /** What the file is for, in plain words. */
  purpose: string;
  /** The website the file comes from. */
  host: string;
  license: string;
  sizeBytes: number;
}

export interface SpeechStatus {
  phase: SpeechPhase;
  receivedBytes: number;
  totalBytes: number;
  sources: SpeechSource[];
  /** Why the last attempt stopped. Null after a cancel. */
  error: string | null;
}

export interface SpeechSetupApi {
  /** Address of the licences, where the app does not show them itself. */
  licences?: string;
  /** Also the check to call before transcription: `phase === 'ready'` means that it can run. */
  status(): Promise<SpeechStatus>;
  /** Starts, or goes on from where an earlier download stopped. Resolves at once; follow it with `onChange`. */
  start(): Promise<void>;
  /** Keeps what has arrived, so the user can go on later. */
  cancel(): Promise<void>;
  /** Removes an unfinished download. */
  discard(): Promise<void>;
  /** Opens Microsoft's own download page for the Visual C++ runtime in the browser. */
  openRuntimePage(): Promise<void>;
  onChange(listener: (status: SpeechStatus) => void): () => void;
}

export interface SplitStatus {
  phase: 'missing' | 'downloading' | 'ready';
  /** How much of the download has arrived, from 0 to 1. */
  share: number;
  megabytes: number;
  error: string | null;
}

/** What separates voice and music has to be fetched once. */
export interface SplitApi {
  status(): Promise<SplitStatus>;
  /** Resolves at once. Ask for the status to follow it. */
  start(): Promise<void>;
  cancel(): Promise<void>;
}

export interface CrashReportStatus {
  enabled: boolean;
  /** Size of the saved report. 0 when there is none. */
  sizeBytes: number;
}

export interface AppInfoApi {
  crashReports(): Promise<CrashReportStatus>;
  setCrashReports(enabled: boolean): Promise<CrashReportStatus>;
  /** Shows the report in File Explorer, so the user can read it and choose to send it. */
  showCrashReport(): Promise<void>;
  deleteCrashReport(): Promise<CrashReportStatus>;
  openNotices(): Promise<void>;
}
