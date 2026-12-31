import type { RecordingApi, RecordingPart, RecordingRole, SavedPart, UnfinishedTake } from '../../../../packages/ui/src/record/types';
import { RECORDING_NAMES } from '../../../../packages/media-local/src/recording';
import type { LocalMediaAsset } from '../../../../packages/ui/src/platform';
import { runTask } from '../engine/client';
import { openFolder, readStored, removeStored } from '../engine/storage';
import { STORAGE_FULL, isQuotaError } from './errors';

const FOLDER = 'takes';

interface TakeFile {
  projectId: string;
  startedAt: string;
  parts: RecordingPart[];
}

const lockName = (takeId: string) => `take:${takeId}`;
const pieceName = (takeId: string, role: RecordingRole, n: number) => `${takeId}.${role}.${String(n).padStart(6, '0')}`;

async function write(name: string, data: Blob | string | Uint8Array<ArrayBuffer>): Promise<void> {
  const writable = await (await (await openFolder(FOLDER)).getFileHandle(name, { create: true })).createWritable();
  try {
    await writable.write(data);
    // Nothing is in the file before this, so a piece is there completely or not at all.
    await writable.close();
  } catch (error) {
    await writable.abort().catch(() => undefined);
    await removeStored(FOLDER, name).catch(() => undefined);
    throw isQuotaError(error) ? new Error(STORAGE_FULL) : error;
  }
}

async function names(takeId?: string): Promise<string[]> {
  const found: string[] = [];
  for await (const name of (await openFolder(FOLDER)).keys()) if (!takeId || name.startsWith(`${takeId}.`)) found.push(name);
  return found.sort();
}

async function readTake(takeId: string): Promise<TakeFile> {
  const file = await readStored(FOLDER, `${takeId}.json`);
  if (!file) throw new Error('That recording is no longer in this browser.');
  return JSON.parse(await file.text()) as TakeFile;
}

/** Every second of a recording is a file of its own. Together they are what the browser recorded. */
async function rawFile(takeId: string, part: RecordingPart): Promise<File | null> {
  const pieces = [];
  for (const name of (await names(takeId)).filter((item) => item.startsWith(`${takeId}.${part.role}.0`))) {
    const piece = await readStored(FOLDER, name);
    if (piece) pieces.push(piece);
  }
  return pieces.length > 0 ? new File(pieces, part.mimeType === 'video/mp4' ? 'raw.mp4' : 'raw.webm', { type: part.mimeType }) : null;
}

export class Recordings implements RecordingApi {
  readonly systemSound = 'ask';
  /** How many pieces of each file are written, and what lets go of the lock that tells other tabs a take is running. */
  private readonly running = new Map<string, { count: Map<RecordingRole, number>; release: () => void }>();
  private readonly percent = new Map<string, number>();
  private readonly urls = new Map<string, string[]>();

  constructor(private readonly keep: (projectId: string, file: File) => Promise<LocalMediaAsset>) {
    window.addEventListener('beforeunload', (event) => {
      if (this.running.size > 0 || this.percent.size > 0) event.preventDefault();
    });
  }

  async problem(): Promise<string | null> {
    const works =
      typeof MediaRecorder !== 'undefined' &&
      navigator.mediaDevices?.getUserMedia !== undefined &&
      typeof FileSystemFileHandle.prototype.createWritable === 'function' &&
      typeof VideoEncoder !== 'undefined' &&
      (await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1280, height: 720 }).then(({ supported }) => supported, () => false));
    return works ? null : 'This browser cannot record video. Use the latest Edge or Chrome on a computer.';
  }

  async begin(projectId: string, takeId: string, parts: RecordingPart[]): Promise<void> {
    await write(`${takeId}.json`, JSON.stringify({ projectId, startedAt: new Date().toISOString(), parts } satisfies TakeFile));
    await new Promise<void>((held) => {
      void navigator.locks.request(
        lockName(takeId),
        () =>
          new Promise<void>((release) => {
            this.running.set(takeId, { count: new Map(), release });
            held();
          }),
      );
    });
  }

  async append(_projectId: string, takeId: string, role: RecordingRole, data: Uint8Array<ArrayBuffer>): Promise<void> {
    const take = this.running.get(takeId);
    if (!take) throw new Error('That recording has ended.');
    const n = take.count.get(role) ?? 0;
    await write(pieceName(takeId, role, n), data);
    take.count.set(role, n + 1);
  }

  async preview(_projectId: string, takeId: string, role: RecordingRole): Promise<string> {
    const part = (await readTake(takeId)).parts.find((item) => item.role === role);
    const file = part && (await rawFile(takeId, part));
    if (!file) throw new Error('Nothing was recorded. Try again.');
    const url = URL.createObjectURL(file);
    this.urls.set(takeId, [...(this.urls.get(takeId) ?? []), url]);
    return url;
  }

  progress(takeId: string): Promise<number> {
    return Promise.resolve(this.percent.get(takeId) ?? 0);
  }

  async finish(projectId: string, takeId: string): Promise<SavedPart[]> {
    this.percent.set(takeId, 0);
    const made: File[] = [];
    const roles: RecordingRole[] = [];
    try {
      const raw = [];
      for (const part of (await readTake(takeId)).parts) {
        const file = await rawFile(takeId, part);
        if (file) raw.push({ part, file });
      }
      if (raw.length === 0) throw new Error('Nothing was recorded. Try again.');
      for (const [i, { part, file }] of raw.entries()) {
        const target = { folder: FOLDER, name: `${takeId}.${part.role}.mp4` };
        await runTask(
          { type: 'recording', file, shape: part.shape, sound: part.sound, target },
          { onProgress: (percent) => this.percent.set(takeId, Math.floor((i * 100 + percent) / raw.length)) },
        );
        const stored = await readStored(FOLDER, target.name);
        if (!stored) throw new Error('The browser removed the recording. Free some disk space and try again.');
        made.push(new File([stored], await this.freeName(projectId, RECORDING_NAMES[part.role]), { type: 'video/mp4' }));
        roles.push(part.role);
      }
      const saved: SavedPart[] = [];
      for (const [i, file] of made.entries()) saved.push({ role: roles[i]!, asset: await this.keep(projectId, file) });
      await this.discard(projectId, takeId).catch(() => undefined);
      return saved;
    } finally {
      this.percent.delete(takeId);
      for (const role of roles) await removeStored(FOLDER, `${takeId}.${role}.mp4`).catch(() => undefined);
    }
  }

  /** Set once by the host, which knows the media of a project. */
  usedNames: (projectId: string) => Promise<string[]> = () => Promise.resolve([]);

  private async freeName(projectId: string, name: string): Promise<string> {
    const used = new Set(await this.usedNames(projectId));
    for (let n = 1; ; n++) if (!used.has(`${name} ${n}.mp4`)) return `${name} ${n}.mp4`;
  }

  async discard(_projectId: string, takeId: string): Promise<void> {
    this.running.get(takeId)?.release();
    this.running.delete(takeId);
    for (const url of this.urls.get(takeId) ?? []) URL.revokeObjectURL(url);
    this.urls.delete(takeId);
    // The description goes last: pieces without one would never be offered or removed again.
    for (const name of (await names(takeId)).sort((a, b) => Number(a.endsWith('.json')) - Number(b.endsWith('.json')))) await removeStored(FOLDER, name);
  }

  async unfinished(projectId: string): Promise<UnfinishedTake[]> {
    const { held = [] } = await navigator.locks.query();
    const busy = new Set(held.map((lock) => lock.name));
    const all = await names();
    const found: UnfinishedTake[] = [];
    for (const name of all.filter((item) => item.endsWith('.json'))) {
      const id = name.slice(0, -'.json'.length);
      // Another tab is recording this one now.
      if (busy.has(lockName(id)) && !this.running.has(id)) continue;
      const take = await readTake(id).catch(() => null);
      if (take?.projectId !== projectId) continue;
      const roles = take.parts.map((part) => part.role).filter((role) => all.includes(pieceName(id, role, 0)));
      if (roles.length > 0) found.push({ id, startedAt: take.startedAt, roles });
      else await this.discard(projectId, id);
    }
    return found;
  }

  async deleteProject(projectId: string): Promise<void> {
    for (const { id } of await this.unfinished(projectId)) await this.discard(projectId, id);
  }
}
