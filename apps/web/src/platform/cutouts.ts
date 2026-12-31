import { cutoutName, planCutout } from '../../../../packages/media-local/src/cutout';
import type { CutoutApi } from '../../../../packages/ui/src/editor/cutoutTypes';
import type { LocalMediaAsset } from '../../../../packages/ui/src/platform';
import type { CutoutAnswer, CutoutAsk } from '../engine/cutout.worker';
import { readStored, removeStored } from '../engine/storage';
import { STORAGE_FULL } from './errors';

const FOLDER = 'people';
type Ask = CutoutAsk extends infer A ? (A extends { id: number } ? Omit<A, 'id'> : never) : never;

interface Job {
  id: string;
  projectId: string;
  fileName: string;
  ask: (ask: Ask) => Promise<Uint8Array<ArrayBuffer> | null>;
  stop: () => void;
}

function startWorker(): Pick<Job, 'ask' | 'stop'> {
  const worker = new Worker(new URL('../engine/cutout.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { done: (result: Uint8Array<ArrayBuffer> | null) => void; fail: (error: Error) => void }>();
  let asked = 0;
  const failAll = (error: Error) => {
    for (const { fail } of waiting.values()) fail(error);
    waiting.clear();
  };
  worker.onmessage = ({ data }: MessageEvent<CutoutAnswer>) => {
    const ask = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) ask?.fail(new Error(data.error.name === 'QuotaExceededError' ? STORAGE_FULL : data.error.message));
    else ask?.done(data.result);
  };
  worker.onerror = () => failAll(new Error('The browser stopped this job, most likely because it ran out of memory. Close other tabs and try again.'));
  return {
    ask: (ask) =>
      new Promise((done, fail) => {
        waiting.set(++asked, { done, fail });
        worker.postMessage({ ...ask, id: asked });
      }),
    stop: () => {
      worker.terminate();
      failAll(new Error('Stopped'));
    },
  };
}

export class Cutouts implements CutoutApi {
  private job: Job | null = null;

  constructor(
    private readonly source: (projectId: string, assetId: string) => Promise<{ file: File; asset: LocalMediaAsset }>,
    private readonly keep: (projectId: string, file: File) => Promise<LocalMediaAsset>,
  ) {}

  begin: CutoutApi['begin'] = async (projectId, piece) => {
    const { file, asset } = await this.source(projectId, piece.assetId);
    if (asset.kind !== 'VIDEO') throw new Error('A person can only be cut out of a video.');
    const plan = planCutout(piece, asset);
    await this.stop();
    const id = crypto.randomUUID();
    const job = (this.job = { id, projectId, fileName: asset.fileName, ...startWorker() });
    await job.ask({ type: 'open', file, plan, target: { folder: FOLDER, name: id } }).catch(async (error: unknown) => {
      await this.stop();
      throw error;
    });
    return { ...plan, jobId: id };
  };

  next: CutoutApi['next'] = async (jobId) => this.open(jobId).ask({ type: 'next' });

  write: CutoutApi['write'] = async (jobId, masks) => void (await this.open(jobId).ask({ type: 'write', masks }));

  finish: CutoutApi['finish'] = async (jobId) => {
    const { projectId, fileName, ask } = this.open(jobId);
    try {
      await ask({ type: 'finish' });
      const made = await readStored(FOLDER, jobId);
      if (!made) throw new Error('The browser removed the cut-out. Free some disk space and try again.');
      return await this.keep(projectId, new File([made], cutoutName(fileName), { type: 'video/mp4' }));
    } finally {
      await this.stop();
    }
  };

  cancel: CutoutApi['cancel'] = async (jobId) => {
    if (this.job?.id === jobId) await this.stop();
  };

  private open(jobId: string): Job {
    if (this.job?.id !== jobId) throw new Error('That cut-out was stopped. Start it again.');
    return this.job;
  }

  private async stop(): Promise<void> {
    const { job } = this;
    this.job = null;
    if (!job) return;
    job.stop();
    await removeStored(FOLDER, job.id).catch(() => undefined);
  }
}
