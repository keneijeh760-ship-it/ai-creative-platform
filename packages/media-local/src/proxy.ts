import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { runFfmpeg } from './ffmpeg';
import { softwareH264Args } from './native-engine';

export interface ProxyRequest {
  absolutePath: string;
  cacheDir: string;
  assetId: string;
  /** Longest edge in pixels (default 960). */
  maxEdge?: number;
  signal?: AbortSignal;
}

export interface ProxyResult {
  proxyPath: string;
  width: number;
  height: number;
  created: boolean;
}

/** Generate (or reuse) a scrubbing proxy — half-res H.264 for timeline preview. */
export async function ensureProxy(input: ProxyRequest): Promise<ProxyResult> {
  const maxEdge = input.maxEdge ?? 960;
  const proxyDir = join(input.cacheDir, input.assetId, 'proxy');
  const proxyPath = join(proxyDir, `proxy-${maxEdge}.mp4`);
  try {
    await fs.access(proxyPath);
    return { proxyPath, width: maxEdge, height: Math.round(maxEdge * 9 / 16), created: false };
  } catch {
    // continue
  }
  await fs.mkdir(proxyDir, { recursive: true });
  // Rename at the end: an interrupted transcode must not be taken for a finished proxy.
  const partialPath = join(proxyDir, `proxy-${maxEdge}.partial.mp4`);
  const args = [
    '-y',
    '-i',
    input.absolutePath,
    '-vf',
    `scale='min(${maxEdge},iw)':-2`,
    ...(await softwareH264Args('proxy')),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '96k',
    '-movflags',
    '+faststart',
    partialPath,
  ];
  try {
    await runFfmpeg(args, { signal: input.signal });
    await fs.rename(partialPath, proxyPath);
  } catch (error) {
    await fs.rm(partialPath, { force: true }).catch(() => undefined);
    throw error;
  }
  return { proxyPath, width: maxEdge, height: Math.round((maxEdge * 9) / 16), created: true };
}

export async function proxyExists(cacheDir: string, assetId: string, maxEdge = 960): Promise<boolean> {
  try {
    await fs.access(join(cacheDir, assetId, 'proxy', `proxy-${maxEdge}.mp4`));
    return true;
  } catch {
    return false;
  }
}

export function proxyWorkDir(outFile: string): string {
  return dirname(outFile);
}
