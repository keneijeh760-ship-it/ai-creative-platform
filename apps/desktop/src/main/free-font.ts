import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { cleanFont, freeFontUrl } from '@acp/media-local';

const MOST_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

/** A free font of the list, from this computer or else from the internet. Only asked for when somebody looks at the list. */
export class FreeFontFiles {
  constructor(
    private readonly folder: string,
    private readonly load: (url: string, init: { signal: AbortSignal; redirect: 'error' }) => Promise<Response>,
  ) {}

  async get(id: unknown, weight: unknown): Promise<Uint8Array<ArrayBuffer>> {
    const url = freeFontUrl(id, weight);
    if (!url) throw new Error('That font is not in the list.');
    const path = join(this.folder, `${String(id)}-${String(weight)}.ttf`);
    const kept = await fs.readFile(path).catch(() => null);
    if (kept) return new Uint8Array(kept);
    const data = await this.download(url);
    await fs.mkdir(this.folder, { recursive: true });
    // Another window may read it at the same moment, so it appears in one go.
    const part = `${path}.${process.pid}.${Date.now()}.part`;
    await fs.writeFile(part, data);
    await fs.rename(part, path).catch(() => fs.rm(part, { force: true }));
    return data;
  }

  private async download(url: string): Promise<Uint8Array<ArrayBuffer>> {
    let response: Response;
    try {
      response = await this.load(url, { signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
    } catch {
      throw new Error('That font could not be downloaded. Check the internet connection.');
    }
    if (!response.ok || Number(response.headers.get('content-length') ?? 0) > MOST_BYTES) throw new Error('That font could not be downloaded. Try another one.');
    const data = new Uint8Array(await response.arrayBuffer());
    // Anything that is not a whole font is refused here, before it is kept.
    cleanFont(data, 'check');
    return data;
  }
}
