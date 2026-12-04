/** Shape of `window.acp`, the only API the renderer gets from the preload script. */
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
}

export const IPC = {
  getConfig: 'acp:get-config',
  sessionGet: 'acp:session:get',
  sessionSet: 'acp:session:set',
  sessionClear: 'acp:session:clear',
  saveFile: 'acp:save-file',
} as const;
