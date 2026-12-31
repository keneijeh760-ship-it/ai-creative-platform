import type { LocalMediaAsset, SmoothCopies } from '../../../../packages/ui/src/platform';
import { runTask } from '../engine/client';
import { openFolder, readStored, removeStored } from '../engine/storage';
import type { MediaStore } from './media-store';

const FOLDER = 'small';
/** Longest side of a copy. Videos this small play smoothly without one. */
const EDGE = 960;
/** Room left for edits and an export. */
const RESERVE = 500 * 1024 * 1024;

/** Small copies of large videos for the preview, one for every content. The export always reads the original. */
export class SmallCopies {
  private readonly urls = new Map<string, string>();
  private readonly failed = new Set<string>();
  private wanted: LocalMediaAsset[] = [];
  private running: { sha256: string; controller: AbortController } | null = null;

  constructor(private readonly media: MediaStore) {}

  /** Starts to make what is missing. Without media, that stops. */
  async state(assets: LocalMediaAsset[] | null): Promise<SmoothCopies> {
    if (!assets) {
      this.wanted = [];
      this.running?.controller.abort();
      return { ready: {}, waiting: 0 };
    }
    const large = assets.filter((asset) => asset.kind === 'VIDEO' && asset.bindingStatus === 'available' && Math.max(asset.width ?? 0, asset.height ?? 0) > EDGE);
    const ready: Record<string, string> = {};
    const missing: LocalMediaAsset[] = [];
    for (const asset of large) {
      const url = await this.url(asset.sha256);
      if (url) ready[asset.id] = url;
      else if (!this.failed.has(asset.sha256)) missing.push(asset);
    }
    // The one that is being made is not done again, which would change the file under the address that was given out.
    this.wanted = missing.filter((asset) => asset.sha256 !== this.running?.sha256);
    void this.work();
    return { ready, waiting: missing.length };
  }

  /** After a project was deleted: copies of media that no project has any more. */
  async forget(assets: LocalMediaAsset[]): Promise<void> {
    for (const sha256 of new Set(assets.map((asset) => asset.sha256))) {
      if (!sha256 || (await this.media.keeps(sha256))) continue;
      if (this.running?.sha256 === sha256) this.running.controller.abort();
      const url = this.urls.get(sha256);
      if (url) URL.revokeObjectURL(url);
      this.urls.delete(sha256);
      await removeStored(FOLDER, sha256);
    }
  }

  private async url(sha256: string): Promise<string | null> {
    const known = this.urls.get(sha256);
    if (known) return known;
    const stored = await readStored(FOLDER, sha256);
    // It is empty until all of it is in place.
    const file = stored?.size ? stored : null;
    // Two questions at once must not make two addresses.
    const url = this.urls.get(sha256) ?? (file && URL.createObjectURL(new File([file], 'copy.mp4', { type: 'video/mp4' })));
    if (url) this.urls.set(sha256, url);
    return url;
  }

  private async work(): Promise<void> {
    if (this.running) return;
    const asset = this.wanted.shift();
    if (!asset) return;
    const { sha256 } = asset;
    if (this.urls.has(sha256)) return this.work();
    const controller = new AbortController();
    this.running = { sha256, controller };
    // Put in place at the end: a copy that was interrupted must not be taken for a finished one.
    const partial = `${sha256}.part`;
    try {
      const { quota = 0, usage = 0 } = await navigator.storage.estimate();
      if (quota - usage < asset.sizeBytes + RESERVE) throw new Error('There is no room for a copy.');
      const { file } = await this.media.fileFor(asset.id);
      await runTask({ type: 'shrink', file, edge: EDGE, target: { folder: FOLDER, name: partial } }, { signal: controller.signal });
      const made = await (await openFolder(FOLDER)).getFileHandle(partial);
      const target = await (await (await openFolder(FOLDER)).getFileHandle(sha256, { create: true })).createWritable();
      await (await made.getFile()).stream().pipeTo(target);
    } catch {
      // The original is played instead.
      if (!controller.signal.aborted) this.failed.add(sha256);
    } finally {
      await removeStored(FOLDER, partial).catch(() => undefined);
      this.running = null;
    }
    void this.work();
  }
}
