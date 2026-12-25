import { formatUsd, usdToNano } from './prices';

export interface BudgetCaps {
  /** Everything ever spent from this computer's ledger. */
  totalUsd: number;
  dailyUsd: number;
  userTotalUsd: number;
  userDailyUsd: number;
  taskUsd: number;
}

/** Sized for a total of about 17 dollars. See docs/ai/MODEL_AND_BUDGET.md. */
export const DEFAULT_CAPS: BudgetCaps = { totalUsd: 15, dailyUsd: 0.5, userTotalUsd: 15, userDailyUsd: 0.5, taskUsd: 0.1 };

export interface SpendContext {
  userId: string;
  taskId: string;
  /** The limit the user set for this task, when it differs from the default. */
  taskCapUsd?: number;
}

export type LedgerEntry =
  | { kind: 'reserve'; id: string; day: string; nano: number; userId: string; taskId: string }
  | { kind: 'settle'; id: string; nano: number };

/** Entries are only ever added. A reservation without a settlement counts as spent, so a crash cannot hide spending. */
export interface LedgerStore {
  load(): Promise<LedgerEntry[]>;
  append(entry: LedgerEntry): Promise<void>;
}

export class MemoryLedgerStore implements LedgerStore {
  constructor(readonly entries: LedgerEntry[] = []) {}
  async load(): Promise<LedgerEntry[]> {
    return [...this.entries];
  }
  async append(entry: LedgerEntry): Promise<void> {
    this.entries.push(entry);
  }
}

export class BudgetExceededError extends Error {
  constructor(
    readonly cap: keyof BudgetCaps,
    message: string,
  ) {
    super(message);
    this.name = 'BudgetExceededError';
  }
}

type Reserve = Extract<LedgerEntry, { kind: 'reserve' }>;

const CAP_TEXT: Record<keyof BudgetCaps, { name: string; reset: string }> = {
  totalUsd: { name: 'The total AI budget', reset: 'It does not reset.' },
  dailyUsd: { name: "Today's AI budget", reset: 'It resets at midnight UTC.' },
  userTotalUsd: { name: 'Your total AI budget', reset: 'It does not reset.' },
  userDailyUsd: { name: 'Your AI budget for today', reset: 'It resets at midnight UTC.' },
  taskUsd: { name: 'The AI budget for this task', reset: 'Start a new task or raise the limit.' },
};

/**
 * One ledger is shared by every agent and by the edit assistant. `reserve` checks and records the amount in the same
 * synchronous step, so calls that start together cannot both take the last of the budget.
 */
export class BudgetLedger {
  private readonly spend = new Map<string, Reserve>();
  private readonly open = new Set<string>();
  private latestDay = '';
  private nextId = 0;

  private constructor(
    private readonly store: LedgerStore,
    private caps: BudgetCaps,
    private readonly now: () => number,
  ) {}

  static async open(store: LedgerStore, caps: BudgetCaps = DEFAULT_CAPS, now: () => number = Date.now): Promise<BudgetLedger> {
    const ledger = new BudgetLedger(store, BudgetLedger.checkCaps(caps), now);
    for (const entry of await store.load()) {
      if (entry.kind === 'reserve') {
        ledger.spend.set(entry.id, { ...entry });
        if (entry.day > ledger.latestDay) ledger.latestDay = entry.day;
      } else {
        const reserved = ledger.spend.get(entry.id);
        if (reserved) reserved.nano = entry.nano;
      }
    }
    return ledger;
  }

  static checkCaps(caps: BudgetCaps): BudgetCaps {
    for (const [name, value] of Object.entries(caps)) {
      if (!Number.isFinite(value) || value < 0 || value > 1_000) throw new Error(`The budget limit ${name} is not valid.`);
    }
    return { ...caps };
  }

  getCaps(): BudgetCaps {
    return { ...this.caps };
  }

  setCaps(caps: BudgetCaps): void {
    this.caps = BudgetLedger.checkCaps(caps);
  }

  /** Never goes backwards, so turning the clock back does not open a fresh daily budget. */
  private today(): string {
    const day = new Date(this.now()).toISOString().slice(0, 10);
    if (day > this.latestDay) this.latestDay = day;
    return this.latestDay;
  }

  private sum(match: (entry: Reserve) => boolean): number {
    let total = 0;
    for (const entry of this.spend.values()) if (match(entry)) total += entry.nano;
    return total;
  }

  spent(scope: { userId?: string; taskId?: string; today?: boolean } = {}): number {
    const day = scope.today ? this.today() : null;
    return this.sum(
      (entry) =>
        (scope.userId === undefined || entry.userId === scope.userId) &&
        (scope.taskId === undefined || entry.taskId === scope.taskId) &&
        (day === null || entry.day === day),
    );
  }

  async reserve(nano: number, context: SpendContext): Promise<string> {
    if (!Number.isSafeInteger(nano) || nano < 0) throw new Error('The amount to reserve is not valid.');
    const day = this.today();
    const { userId, taskId, taskCapUsd } = context;
    const checks: [keyof BudgetCaps, number][] = [
      ['taskUsd', this.spent({ taskId })],
      ['userDailyUsd', this.spent({ userId, today: true })],
      ['userTotalUsd', this.spent({ userId })],
      ['dailyUsd', this.spent({ today: true })],
      ['totalUsd', this.spent()],
    ];
    for (const [cap, used] of checks) {
      const limit = usdToNano(cap === 'taskUsd' && taskCapUsd !== undefined ? taskCapUsd : this.caps[cap]);
      if (used + nano <= limit) continue;
      const { name, reset } = CAP_TEXT[cap];
      throw new BudgetExceededError(
        cap,
        `${name} is ${formatUsd(limit)}. ${formatUsd(used)} is used and the next step could cost up to ${formatUsd(nano)}, so it was not started. ${reset}`,
      );
    }
    const entry: Reserve = { kind: 'reserve', id: `${this.now().toString(36)}-${(this.nextId++).toString(36)}-${Math.random().toString(36).slice(2, 10)}`, day, nano, userId, taskId };
    this.spend.set(entry.id, entry);
    this.open.add(entry.id);
    try {
      await this.store.append({ ...entry });
    } catch (error) {
      this.spend.delete(entry.id);
      this.open.delete(entry.id);
      throw error;
    }
    return entry.id;
  }

  async settle(id: string, nano: number): Promise<void> {
    const entry = this.spend.get(id);
    if (!entry || !this.open.has(id)) throw new Error('This reservation was already settled.');
    this.open.delete(id);
    entry.nano = Math.max(0, Math.ceil(nano));
    await this.store.append({ kind: 'settle', id, nano: entry.nano });
  }
}
