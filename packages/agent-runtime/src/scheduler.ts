/** Limits how many tasks run at once. Waiting tasks start in the order they came. */
export class Semaphore {
  private free: number;
  private readonly queue: { start: () => void }[] = [];

  constructor(size: number) {
    this.free = size;
  }

  acquire(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(new Error('Cancelled'));
    if (this.free > 0) {
      this.free -= 1;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const abort = () => {
        this.queue.splice(this.queue.indexOf(item), 1);
        reject(new Error('Cancelled'));
      };
      const item = {
        start: () => {
          signal?.removeEventListener('abort', abort);
          resolve();
        },
      };
      this.queue.push(item);
      signal?.addEventListener('abort', abort, { once: true });
    });
  }

  release(): void {
    const next = this.queue.shift();
    if (next) next.start();
    else this.free += 1;
  }
}

/** One holder per key at a time. Used so that only one agent writes to a project at once. */
export class KeyedLock {
  private readonly locks = new Map<string, Semaphore>();

  async run<T>(key: string, signal: AbortSignal, work: () => Promise<T>): Promise<T> {
    const lock = this.locks.get(key) ?? new Semaphore(1);
    this.locks.set(key, lock);
    await lock.acquire(signal);
    try {
      return await work();
    } finally {
      lock.release();
    }
  }
}

export type RunEnd = 'finished' | 'paused' | 'cancelled' | 'failed';

export interface RunControl {
  signal: AbortSignal;
  /** Gives up the slot while waiting for the user, so other tasks can go on. */
  offSlot<T>(wait: () => Promise<T>): Promise<T>;
}

interface Run {
  controller: AbortController;
  stop: 'paused' | 'cancelled' | null;
  done: Promise<RunEnd>;
}

/** Runs tasks side by side. A task that fails ends alone. Pausing stops a run; starting it again continues from its saved state. */
export class Scheduler {
  private readonly slots: Semaphore;
  private readonly runs = new Map<string, Run>();

  constructor(concurrency = 2) {
    this.slots = new Semaphore(concurrency);
  }

  isActive(id: string): boolean {
    return this.runs.has(id);
  }

  start(id: string, hooks: { work: (control: RunControl) => Promise<void>; onStart: () => void; onEnd: (end: RunEnd, error: unknown) => void | Promise<void> }): Promise<RunEnd> {
    if (this.runs.has(id)) throw new Error('This task is already running.');
    const controller = new AbortController();
    const { signal } = controller;
    const execute = async (): Promise<RunEnd> => {
      let holding = false;
      let end: RunEnd = 'finished';
      let failure: unknown = null;
      const take = async () => {
        await this.slots.acquire(signal);
        holding = true;
      };
      const give = () => {
        if (holding) this.slots.release();
        holding = false;
      };
      try {
        await take();
        hooks.onStart();
        await hooks.work({
          signal,
          offSlot: async (wait) => {
            give();
            try {
              return await wait();
            } finally {
              // Also after a "no": the task goes on and needs its slot back. Throws when the task was stopped.
              await take();
            }
          },
        });
        if (signal.aborted) end = run.stop ?? 'cancelled';
      } catch (error) {
        end = signal.aborted ? (run.stop ?? 'cancelled') : 'failed';
        failure = error;
      } finally {
        give();
        this.runs.delete(id);
      }
      await hooks.onEnd(end, failure);
      return end;
    };
    const run: Run = { controller, stop: null, done: Promise.resolve('finished') };
    this.runs.set(id, run);
    run.done = execute();
    return run.done;
  }

  async stop(id: string, reason: 'paused' | 'cancelled'): Promise<void> {
    const run = this.runs.get(id);
    if (!run) return;
    run.stop ??= reason;
    run.controller.abort();
    await run.done;
  }

  async stopAll(reason: 'paused' | 'cancelled'): Promise<void> {
    await Promise.all([...this.runs.keys()].map((id) => this.stop(id, reason)));
  }
}
