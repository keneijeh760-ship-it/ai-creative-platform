import { randomUUID } from 'node:crypto';

export type BackgroundExportStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

export interface BackgroundExportJob {
  id: string;
  projectId: string;
  status: BackgroundExportStatus;
  progress: number;
  outFile: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * In-process background export queue for desktop.
 * Mobile adapters can swap storage (WorkManager / BGTaskScheduler) behind the same job shape.
 */
export class BackgroundExportQueue {
  private readonly jobs = new Map<string, BackgroundExportJob>();
  private readonly controllers = new Map<string, AbortController>();

  enqueue(projectId: string, outFile: string): BackgroundExportJob {
    const now = new Date().toISOString();
    const job: BackgroundExportJob = {
      id: randomUUID(),
      projectId,
      status: 'QUEUED',
      progress: 0,
      outFile,
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    this.jobs.set(job.id, job);
    return { ...job };
  }

  get(id: string): BackgroundExportJob | null {
    const job = this.jobs.get(id);
    return job ? { ...job } : null;
  }

  begin(id: string): AbortSignal {
    const job = this.jobs.get(id);
    if (!job) throw new Error('Export job not found');
    const controller = new AbortController();
    this.controllers.set(id, controller);
    this.patch(id, { status: 'RUNNING', progress: 1 });
    return controller.signal;
  }

  progress(id: string, progress: number): void {
    this.patch(id, { progress: Math.max(0, Math.min(100, progress)) });
  }

  succeed(id: string, outFile: string): void {
    this.controllers.delete(id);
    this.patch(id, { status: 'SUCCEEDED', progress: 100, outFile, error: null });
  }

  fail(id: string, error: string): void {
    this.controllers.delete(id);
    this.patch(id, { status: 'FAILED', error });
  }

  cancel(id: string): void {
    const controller = this.controllers.get(id);
    controller?.abort();
    this.controllers.delete(id);
    const job = this.jobs.get(id);
    if (job && (job.status === 'QUEUED' || job.status === 'RUNNING')) {
      this.patch(id, { status: 'CANCELLED', error: null });
    }
  }

  private patch(id: string, patch: Partial<BackgroundExportJob>): void {
    const job = this.jobs.get(id);
    if (!job) return;
    Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  }
}
