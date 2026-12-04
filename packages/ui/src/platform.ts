/**
 * Everything the shared UI needs from its host. The Electron app implements this over its preload bridge;
 * a future Next.js client would implement it with browser APIs (httpOnly cookie refresh, anchor downloads).
 */
export interface PlatformAdapter {
  readonly kind: 'desktop' | 'web';
  readonly apiBaseUrl: string;
  readonly appVersion: string;
  /** Long-lived refresh token persisted by the host in OS-protected storage. */
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clearRefreshToken(): Promise<void>;
  /** Whether refresh tokens survive restarts (false when OS encryption is unavailable). */
  readonly persistsSession: boolean;
  /** Downloads a presigned URL to a user-chosen location. Resolves false when the user cancels. */
  saveFile(url: string, suggestedName: string): Promise<{ saved: boolean; path: string | null }>;
}
