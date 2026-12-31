import { appendFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseRecordingParts, RECORDING_NAMES, type RecordingPart, type RecordingRole, writeFinishedRecording } from '@acp/media-local';
import { assertIpcUuid } from './ipc-validation';

/** Far more than a second of video. */
const MAX_PIECE_BYTES = 64 * 1024 * 1024;

interface TakeFile {
  startedAt: string;
  parts: RecordingPart[];
}

/**
 * Camera and screen recordings on their way into a project. The raw files grow on the disk while the recording runs, in
 * a folder of their own next to the finished ones, and go only when they were finished or thrown away.
 */
export class LocalTakes {
  private readonly controller = new AbortController();
  private readonly percent = new Map<string, number>();

  constructor(private readonly root: string) {}

  /** Synchronous, because the app is about to exit. The raw files stay. */
  shutdown(): void {
    this.controller.abort();
  }

  private folder(projectId: string, takeId?: unknown): string {
    const base = join(this.root, assertIpcUuid(projectId, 'Invalid project id'), 'unfinished');
    return takeId === undefined ? base : join(base, assertIpcUuid(takeId, 'Invalid recording'));
  }

  private async read(projectId: string, takeId: unknown): Promise<TakeFile> {
    const { startedAt, parts } = JSON.parse(await readFile(join(this.folder(projectId, takeId), 'take.json'), 'utf8')) as TakeFile;
    return { startedAt: String(startedAt), parts: parseRecordingParts(parts) };
  }

  async begin(projectId: string, takeId: unknown, partsInput: unknown): Promise<void> {
    const parts = parseRecordingParts(partsInput);
    const folder = this.folder(projectId, takeId);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'take.json'), JSON.stringify({ startedAt: new Date().toISOString(), parts } satisfies TakeFile), { flag: 'wx' });
  }

  async append(projectId: string, takeId: unknown, role: unknown, data: unknown): Promise<void> {
    if (!(data instanceof Uint8Array) || data.length > MAX_PIECE_BYTES) throw new Error('Invalid recording');
    const { parts } = await this.read(projectId, takeId);
    const part = parts.find((item) => item.role === role);
    if (!part) throw new Error('Invalid recording');
    await appendFile(join(this.folder(projectId, takeId), `${part.role}.part`), data);
  }

  /** For playing the raw recording in the window. Null for anything that is not there. */
  async raw(projectId: string, takeId: string, role: string): Promise<{ path: string; mimeType: string } | null> {
    try {
      const part = (await this.read(projectId, takeId)).parts.find((item) => item.role === role);
      return part ? { path: join(this.folder(projectId, takeId), `${part.role}.part`), mimeType: part.mimeType } : null;
    } catch {
      return null;
    }
  }

  progress(takeId: unknown): number {
    return this.percent.get(String(takeId)) ?? 0;
  }

  /** `keep` puts the finished files in the project. The raw ones go only after that. */
  async finish<T>(projectId: string, takeId: unknown, keep: (files: string[]) => Promise<T[]>): Promise<{ role: RecordingRole; asset: T }[]> {
    const folder = this.folder(projectId, takeId);
    const id = String(takeId);
    if (this.percent.has(id)) throw new Error('This recording is being saved already.');
    this.percent.set(id, 0);
    const made: string[] = [];
    try {
      const written = [];
      for (const part of (await this.read(projectId, takeId)).parts) {
        const raw = join(folder, `${part.role}.part`);
        if (((await stat(raw).catch(() => null))?.size ?? 0) > 0) written.push({ part, raw });
      }
      if (written.length === 0) throw new Error('Nothing was recorded. Try again.');
      for (const [i, { part, raw }] of written.entries()) {
        const target = this.freeName(projectId, RECORDING_NAMES[part.role]);
        await writeFinishedRecording(raw, target, part, {
          signal: this.controller.signal,
          onProgress: (fraction) => this.percent.set(id, Math.min(99, Math.floor(((i + fraction) / written.length) * 100))),
        });
        made.push(target);
      }
      const assets = await keep(made);
      // The recording is in the project now. Raw files that cannot be removed are only wasted space.
      await this.discard(projectId, takeId).catch(() => undefined);
      return written.map(({ part }, i) => ({ role: part.role, asset: assets[i]! }));
    } catch (error) {
      for (const file of made) await rm(file, { force: true }).catch(() => undefined);
      throw error;
    } finally {
      this.percent.delete(id);
    }
  }

  private freeName(projectId: string, name: string): string {
    for (let n = 1; ; n++) {
      const path = join(this.root, projectId, `${name} ${n}.mp4`);
      if (!existsSync(path)) return path;
    }
  }

  async discard(projectId: string, takeId: unknown): Promise<void> {
    await rm(this.folder(projectId, takeId), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }

  async unfinished(projectId: string): Promise<{ id: string; startedAt: string; roles: RecordingRole[] }[]> {
    const found = [];
    for (const id of await readdir(this.folder(projectId)).catch(() => [] as string[])) {
      try {
        const { startedAt, parts } = await this.read(projectId, id);
        const sizes = await Promise.all(parts.map((part) => stat(join(this.folder(projectId, id), `${part.role}.part`)).then((file) => file.size, () => 0)));
        const roles = parts.filter((_part, i) => sizes[i]! > 0).map((part) => part.role);
        if (roles.length > 0) found.push({ id, startedAt, roles });
        else await this.discard(projectId, id);
      } catch {
        // Not a recording, or one without its description. It is left alone.
      }
    }
    return found;
  }
}
