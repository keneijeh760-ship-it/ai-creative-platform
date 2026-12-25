import { STORAGE_FULL } from '../platform/errors';
import type { Task, TaskResults, WorkerReply } from './protocol';

export const CANCELLED = 'Cancelled';

/**
 * Runs one task in its own worker and ends the worker with it. Cancelling therefore always works, and memory held by
 * decoders goes back to the system after every job.
 */
export function runTask<T extends Task['type']>(
  task: Extract<Task, { type: T }>,
  options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
): Promise<TaskResults[T]> {
  const { signal, onProgress } = options;
  return new Promise((done, fail) => {
    if (signal?.aborted) return fail(new Error(CANCELLED));
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const finish = (settle: () => void) => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
      settle();
    };
    const onAbort = () => finish(() => fail(new Error(CANCELLED)));
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') onProgress?.(data.percent);
      else if (data.type === 'done') finish(() => done(data.result as TaskResults[T]));
      else finish(() => fail(new Error(data.name === 'QuotaExceededError' ? STORAGE_FULL : data.message)));
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() => fail(new Error('The browser stopped this job, most likely because it ran out of memory. Close other tabs and try again.')));
    };
    worker.postMessage(task);
  });
}
