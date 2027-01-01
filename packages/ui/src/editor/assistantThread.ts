import { useSyncExternalStore } from 'react';
import type { ChangeLine } from './describeAction';

export interface ProposalSnapshot {
  rationale: string;
  lines: ChangeLine[];
  isMock: boolean;
  modelKey: string;
  fallbackReason: string | null;
  inspectedFrames: number;
  egressBytes: number;
  baseRevision: number;
}

export type ThreadEntry =
  | { id: string; kind: 'request'; text: string; context: string[] }
  | {
      id: string;
      kind: 'reply';
      status:
        | 'working'
        | 'proposed'
        | 'applying'
        | 'applied'
        | 'undone'
        | 'rejected'
        | 'failed'
        | 'cancelled'
        | 'expired'
        /** Something other than an edit was the answer. It is in `answer`. */
        | 'answered';
      startedAt: number;
      endedAt: number | null;
      proposal: ProposalSnapshot | null;
      appliedRevision: number | null;
      error: string | null;
      answer?: string;
    };
export type ReplyEntry = Extract<ThreadEntry, { kind: 'reply' }>;

const EMPTY: ThreadEntry[] = [];

/** Conversations live for as long as the app is open, one per project. Nothing is written to disk. */
class ThreadStore {
  private readonly threads = new Map<string, ThreadEntry[]>();
  private readonly listeners = new Set<() => void>();

  read = (projectId: string): ThreadEntry[] => this.threads.get(projectId) ?? EMPTY;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private write(projectId: string, entries: ThreadEntry[]): void {
    this.threads.set(projectId, entries);
    for (const listener of this.listeners) listener();
  }

  begin(projectId: string, text: string, context: string[]): string {
    const id = crypto.randomUUID();
    this.expire(projectId);
    this.write(projectId, [
      ...this.read(projectId),
      { id: `${id}-request`, kind: 'request', text, context },
      {
        id,
        kind: 'reply',
        status: 'working',
        startedAt: Date.now(),
        endedAt: null,
        proposal: null,
        appliedRevision: null,
        error: null,
      },
    ]);
    return id;
  }

  /** A request that gets words back at once. */
  answer(projectId: string, text: string, context: string[], answer: string): void {
    this.update(projectId, this.begin(projectId, text, context), { status: 'answered', endedAt: Date.now(), answer });
  }

  update(projectId: string, id: string, change: Partial<ReplyEntry>): void {
    this.write(
      projectId,
      this.read(projectId).map((entry) =>
        entry.id === id && entry.kind === 'reply' ? { ...entry, ...change } : entry,
      ),
    );
  }

  /** Follows an applied edit through undo and redo, whichever control was used. `before` is the revision that was left. */
  stepped(projectId: string, step: 'undo' | 'redo', before: number, after: number): void {
    const from = step === 'undo' ? 'applied' : 'undone';
    const entry = this.read(projectId).find(
      (item) => item.kind === 'reply' && item.status === from && item.appliedRevision === before,
    );
    if (!entry) return;
    this.update(projectId, entry.id, {
      status: step === 'undo' ? 'undone' : 'applied',
      appliedRevision: after,
    });
  }

  /** The host keeps only the newest proposal, so anything older that was never answered can no longer be applied. */
  expire(projectId: string): void {
    const open = (entry: ThreadEntry): entry is ReplyEntry =>
      entry.kind === 'reply' && ['working', 'proposed', 'applying'].includes(entry.status);
    if (!this.read(projectId).some(open)) return;
    this.write(
      projectId,
      this.read(projectId).map((entry) =>
        open(entry)
          ? {
              ...entry,
              status: entry.status === 'working' ? 'cancelled' : 'expired',
              endedAt: entry.endedAt ?? Date.now(),
            }
          : entry,
      ),
    );
  }

  clear(projectId: string): void {
    this.write(projectId, EMPTY);
  }
}

export const assistantThreads = new ThreadStore();

export function useThread(projectId: string): ThreadEntry[] {
  const read = () => assistantThreads.read(projectId);
  return useSyncExternalStore(assistantThreads.subscribe, read, read);
}
