import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { SplitFile } from '@acp/media-local';
import type { SplitStatus } from '@acp/ui';
import type { SplitWork } from '../split-worker';

export interface SplitModel {
  name: string;
  url: string;
  sizeBytes: number;
  sha256: string;
}

/** One exact version. The checksum decides whether a file is used, not the website. */
const FROM = 'https://huggingface.co/csukuangfj/sherpa-onnx-spleeter-2stems-fp16/resolve/93ba771920ade509f8cbd6825b1a90856c797e08';
export const SPLIT_MODELS: SplitModel[] = [
  { name: 'voice.onnx', url: `${FROM}/vocals.fp16.onnx`, sizeBytes: 19_681_017, sha256: '24cef84aedcd1fe87c0b743ef3370ad34dc1fabf6c9014d6128a75a538c7b668' },
  { name: 'music.onnx', url: `${FROM}/accompaniment.fp16.onnx`, sizeBytes: 19_681_024, sha256: 'd14cea55793cc531a5875f5f4da08207d1c5ab9292e8e0099a104eecb014fcc0' },
];
const STALL_MS = 45_000;

const sizeOf = (path: string): Promise<number> => fs.stat(path).then((stat) => stat.size, () => 0);

export interface SplitSetupOptions {
  folder: string;
  /** What runs the networks. It comes with the app. */
  program: string;
  worker: string;
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
  models?: SplitModel[];
}

/** Fetches the two networks after the user agrees, and separates sound with them on this computer. */
export class SplitSetup {
  private readonly models: SplitModel[];
  private running: { controller: AbortController; done: Promise<void> } | null = null;
  private received = 0;
  private error: string | null = null;

  constructor(private readonly options: SplitSetupOptions) {
    this.models = options.models ?? SPLIT_MODELS;
  }

  async status(): Promise<SplitStatus> {
    const total = this.models.reduce((sum, model) => sum + model.sizeBytes, 0);
    const phase = (await this.ready()) ? 'ready' : this.running ? 'downloading' : 'missing';
    return { phase, share: phase === 'ready' ? 1 : Math.min(1, this.received / total), megabytes: Math.round(total / 1e6), error: this.running ? null : this.error };
  }

  start(): void {
    if (this.running) return;
    const controller = new AbortController();
    this.error = null;
    const done = this.download(controller.signal)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) this.error = error instanceof SplitError ? error.message : 'The download stopped. Check the connection and the free disk space, then try again.';
      })
      .finally(() => {
        this.running = null;
        this.received = 0;
      });
    this.running = { controller, done };
  }

  async cancel(): Promise<void> {
    this.running?.controller.abort();
    await this.running?.done;
  }

  async settled(): Promise<void> {
    await this.running?.done;
  }

  /** For `writeCleanSound`. */
  readonly split: SplitFile = async (from, to, keep, signal) => {
    if (!(await this.ready())) throw new Error('Get the download for separating voice and music first.');
    signal?.throwIfAborted();
    const work: SplitWork = { program: this.options.program, models: this.options.folder, from, to, keep };
    const worker = new Worker(this.options.worker, { workerData: work });
    const stop = () => void worker.terminate();
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const answer = await new Promise<{ error?: string }>((resolve, reject) => {
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', () => reject(new Error('Separating stopped before it was done. Try again.')));
      });
      signal?.throwIfAborted();
      if (answer.error) throw new Error(`The sound could not be separated: ${answer.error}`);
    } finally {
      signal?.removeEventListener('abort', stop);
      await worker.terminate();
    }
  };

  private async ready(): Promise<boolean> {
    const sizes = await Promise.all(this.models.map((model) => sizeOf(join(this.options.folder, model.name))));
    return sizes.every((size, i) => size === this.models[i]!.sizeBytes);
  }

  private async download(signal: AbortSignal): Promise<void> {
    await fs.mkdir(this.options.folder, { recursive: true });
    let before = 0;
    for (const model of this.models) {
      const target = join(this.options.folder, model.name);
      if ((await sizeOf(target)) !== model.sizeBytes) await this.fetchModel(model, target, before, signal);
      before += model.sizeBytes;
      this.received = before;
    }
  }

  private async fetchModel(model: SplitModel, target: string, before: number, signal: AbortSignal): Promise<void> {
    // A connection that stays open without sending anything would otherwise wait for ever.
    const stalled = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stalled.abort(), STALL_MS);
    };
    alive();
    const part = `${target}.part`;
    const file = await fs.open(part, 'w');
    try {
      const response = await this.options.fetch(model.url, { signal: AbortSignal.any([signal, stalled.signal]) });
      if (!response.ok || !response.body) throw new SplitError(`The download site answered with error ${response.status}. Try again later.`);
      const hash = createHash('sha256');
      let size = 0;
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        alive();
        size += chunk.length;
        if (size > model.sizeBytes) break;
        hash.update(chunk);
        await file.write(chunk);
        this.received = before + size;
      }
      if (size !== model.sizeBytes || hash.digest('hex') !== model.sha256) throw new SplitError('The download was not complete, so it was deleted. Try again.');
      await file.close();
      await fs.rename(part, target);
    } finally {
      clearTimeout(timer);
      await file.close().catch(() => undefined);
      await fs.rm(part, { force: true });
    }
  }
}

class SplitError extends Error {}
