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
  /** Set when the AI of the plan and all bought credits are used up. `service` is a limit of all users together. */
  limit: { kind: 'month' | 'day' | 'service'; resetsAt: number } | null;
  /** The pack of extra AI on sale, or null. `months` says how many months of the plan's AI it is worth. */
  credits: { price: string; months: number } | null;
  checkedAt: number | null;
}

export interface LicenceApi {
  /** What is known now. With `check` the server is asked first. */
  get(check?: boolean): Promise<LicenceView>;
  /** Asks the server about the key and keeps it only when the server knows it. */
  setKey(key: string): Promise<LicenceView>;
  removeKey(): Promise<LicenceView>;
  setAiWanted(wanted: boolean): Promise<LicenceView>;
  /** Opens the page to buy a plan, the one to change the card or cancel, or the payment for extra credits, in the browser. */
  open(page: 'buy' | 'manage' | 'credits'): Promise<void>;
}
