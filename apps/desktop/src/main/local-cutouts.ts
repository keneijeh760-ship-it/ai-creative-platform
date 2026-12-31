import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { CUTOUT_FRAME_BYTES, CUTOUT_GROUP, CutoutJob, cutoutName, type CutoutPlan, planCutout } from '@acp/media-local';
import type { LocalMediaAsset } from '../shared/bridge';
import { assertIpcUuid, assertSeconds } from './ipc-validation';

const jobIdOf = (value: unknown): string => assertIpcUuid(value, 'Invalid cut-out id');

function pieceOf(value: unknown): { assetId: string; startSeconds: number; seconds: number } {
  const { assetId, startSeconds, seconds } = (value ?? {}) as Record<string, unknown>;
  const length = assertSeconds(seconds);
  if (length === 0) throw new Error('Invalid moment');
  return { assetId: assertIpcUuid(assetId, 'Invalid media id'), startSeconds: assertSeconds(startSeconds), seconds: length };
}

interface Source {
  absolutePath: string;
  fileName: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  frameRate: string | null;
  durationSeconds: number | null;
}
interface Running {
  id: string;
  projectId: string;
  folder: string;
  job: CutoutJob;
}

/** Makes the masks of people that are cut out. The page only ever sees small pictures and an id, never a path. */
export class LocalCutouts {
  private running: Running | null = null;
  private closed = false;

  constructor(
    private readonly root: string,
    private readonly source: (projectId: string, assetId: string) => Promise<Source>,
    private readonly keep: (projectId: string, files: string[]) => Promise<LocalMediaAsset[]>,
  ) {}

  async begin(projectId: string, input: unknown): Promise<CutoutPlan & { jobId: string }> {
    const piece = pieceOf(input);
    const source = await this.source(projectId, piece.assetId);
    if (source.kind !== 'VIDEO') throw new Error('A person can only be cut out of a video.');
    const plan = planCutout(piece, source);
    // A page that was reloaded has forgotten its job.
    await this.stop();
    if (this.closed) throw new Error('The app is closing.');
    const id = randomUUID();
    const folder = join(this.root, projectId, 'people', id);
    await fs.mkdir(folder, { recursive: true });
    const job = await CutoutJob.open(source.absolutePath, join(folder, cutoutName(source.fileName)), plan).catch(async (error: unknown) => {
      await fs.rm(folder, { recursive: true, force: true });
      throw error;
    });
    this.running = { id, projectId, folder, job };
    return { ...plan, jobId: id };
  }

  next(jobId: unknown): Promise<Uint8Array | null> {
    return this.open(jobId).job.next();
  }

  write(jobId: unknown, masks: unknown): Promise<void> {
    const { job } = this.open(jobId);
    if (!(masks instanceof Uint8Array) || masks.byteLength > CUTOUT_GROUP * CUTOUT_FRAME_BYTES) throw new Error('Invalid mask');
    return job.write(masks);
  }

  async finish(jobId: unknown): Promise<LocalMediaAsset> {
    const running = this.open(jobId);
    const file = await running.job.finish();
    if (this.running === running) this.running = null;
    const [asset] = await this.keep(running.projectId, [file]);
    if (!asset) throw new Error('The cut-out could not be added to the project.');
    return asset;
  }

  async cancel(jobId: unknown): Promise<void> {
    if (this.running?.id === jobIdOf(jobId)) await this.stop();
  }

  shutdown(): void {
    this.closed = true;
    void this.stop();
  }

  private open(jobId: unknown): Running {
    if (!this.running || this.running.id !== jobIdOf(jobId)) throw new Error('That cut-out was stopped. Start it again.');
    return this.running;
  }

  private async stop(): Promise<void> {
    const { running } = this;
    this.running = null;
    if (!running) return;
    await running.job.stop();
    await fs.rm(running.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
  }
}
