import { createWriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as WebReadableStream } from 'node:stream/web';
import { type BrowserWindow, app, dialog, net } from 'electron';

const MAX_NAME = 120;

/** Strips path separators and characters Windows/macOS reject, keeping the extension. */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex -- control characters are invalid in file names
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, MAX_NAME);
  return cleaned || 'download';
}

export function assertAllowedDownloadUrl(raw: unknown, allowedOrigins: string[]): URL {
  if (typeof raw !== 'string' || raw.length > 4096) throw new Error('Invalid download URL');
  const url = new URL(raw);
  if (!allowedOrigins.includes(url.origin)) throw new Error(`Downloads are only allowed from configured storage (${url.origin} is not)`);
  return url;
}

/** Asks where to save, then streams the presigned object to a temp file and renames it into place. */
export async function saveRemoteFile(
  window: BrowserWindow | null,
  url: URL,
  suggestedName: string,
): Promise<{ saved: boolean; path: string | null }> {
  const defaultPath = join(app.getPath('downloads'), sanitizeFileName(suggestedName));
  const options = { defaultPath, properties: ['showOverwriteConfirmation' as const, 'createDirectory' as const] };
  const choice = window ? await dialog.showSaveDialog(window, options) : await dialog.showSaveDialog(options);
  if (choice.canceled || !choice.filePath) return { saved: false, path: null };

  const res = await net.fetch(url.toString());
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const temp = `${choice.filePath}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body as WebReadableStream), createWriteStream(temp));
    await rename(temp, choice.filePath);
  } catch (err) {
    await rm(temp, { force: true });
    throw err;
  }
  return { saved: true, path: choice.filePath };
}
