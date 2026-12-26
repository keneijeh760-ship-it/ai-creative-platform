/** What the app knows about the user's plan. The key itself never reaches the window, only its last four letters. */
export interface LicenceView {
  /** False when this copy of the app was built without an address of our AI server. */
  offered: boolean;
  keyEnding: string | null;
  /** The key could not be saved safely, so it is forgotten when the app closes. */
  onlyUntilClosed: boolean;
  /** The user's own switch. */
  aiWanted: boolean;
  /** `unchecked` means the server has not been reached for a long time. It takes nothing away. */
  state: 'none' | 'active' | 'grace' | 'ended' | 'off' | 'unchecked';
  aiReady: boolean;
  /** Why AI is not ready, or null. */
  problem: string | null;
  paidUntil: number | null;
  renews: boolean;
  canManage: boolean;
  usage: { month: { usedUsd: number; limitUsd: number; resetsAt: number }; day: { usedUsd: number; limitUsd: number } } | null;
  checkedAt: number | null;
}

export interface LicenceApi {
  /** What is known now. With `check` the server is asked first. */
  get(check?: boolean): Promise<LicenceView>;
  /** Asks the server about the key and keeps it only when the server knows it. */
  setKey(key: string): Promise<LicenceView>;
  removeKey(): Promise<LicenceView>;
  setAiWanted(wanted: boolean): Promise<LicenceView>;
  /** Opens the page to buy a plan, or the one to change the card or cancel, in the browser. */
  open(page: 'buy' | 'manage'): Promise<void>;
}
