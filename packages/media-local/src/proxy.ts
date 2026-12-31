import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { runFfmpeg } from './ffmpeg';
import { softwareH264Args } from './native-engine';
import { probeMedia } from './probe';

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

/** Where the copy is. Files of earlier versions had another name, and colors that differed from the original. */
export const proxyFile = (cacheDir: string, assetId: string, maxEdge = 960): string => join(cacheDir, assetId, 'proxy', `copy-${maxEdge}.mp4`);

/** Generate (or reuse) a scrubbing proxy — half-res H.264 for timeline preview. The export never reads it. */
export async function ensureProxy(input: ProxyRequest): Promise<ProxyResult> {
  const maxEdge = input.maxEdge ?? 960;
  const proxyDir = join(input.cacheDir, input.assetId, 'proxy');
  const proxyPath = proxyFile(input.cacheDir, input.assetId, maxEdge);
  try {
    await fs.access(proxyPath);
    return { proxyPath, width: maxEdge, height: Math.round(maxEdge * 9 / 16), created: false };
  } catch {
    // continue
  }
  await fs.mkdir(proxyDir, { recursive: true });
  // Rename at the end: an interrupted transcode must not be taken for a finished proxy.
  const partialPath = join(proxyDir, `copy-${maxEdge}.partial.mp4`);
  const { colorSpace, height } = await probeMedia(input.absolutePath, { signal: input.signal });
  // Players take small files without a color standard for the old one and large files for the new one. The copy is small.
  const matrix = colorSpace && colorSpace !== 'unknown' ? '' : `:in_color_matrix=${(height ?? 0) >= 720 ? 'bt709' : 'bt601'}`;
  const longest = (side: string, other: string) => `'if(gte(${side},${other}),min(${maxEdge},${side}),-2)'`;
  const args = [
    '-y',
    '-i',
    input.absolutePath,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    `scale=w=${longest('iw', 'ih')}:h=${longest('ih', 'iw+1')}${matrix}:out_color_matrix=bt709:out_range=tv,setsar=1`,
    ...(await softwareH264Args('proxy')),
    '-pix_fmt',
    'yuv420p',
    '-g',
    '15',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-c:a',
    'aac',
    '-aac_coder',
    'fast',
    '-b:a',
    '96k',
    '-movflags',
    '+faststart',
    partialPath,
  ];
  try {
    await runFfmpeg(args, { signal: input.signal });
    await fs.rename(partialPath, proxyPath);
    await fs.rm(join(proxyDir, `proxy-${maxEdge}.mp4`), { force: true });
  } catch (error) {
    await fs.rm(partialPath, { force: true }).catch(() => undefined);
    throw error;
  }
  return { proxyPath, width: maxEdge, height: Math.round((maxEdge * 9) / 16), created: true };
}

export async function proxyExists(cacheDir: string, assetId: string, maxEdge = 960): Promise<boolean> {
  try {
    await fs.access(proxyFile(cacheDir, assetId, maxEdge));
    return true;
  } catch {
    return false;
  }
}

export function proxyWorkDir(outFile: string): string {
  return dirname(outFile);
}
