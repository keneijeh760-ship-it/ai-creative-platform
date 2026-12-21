import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { runFfmpeg } from './ffmpeg';
import { probeMedia } from './probe';
import type { MediaIndex, SilenceRange } from './types';

function invertSilence(duration: number, silence: SilenceRange[], minKeep = 0.35): SilenceRange[] {
  const sorted = silence.slice().sort((a, b) => a.startSeconds - b.startSeconds);
  const keep: SilenceRange[] = [];
  let cursor = 0;
  for (const s of sorted) {
    if (s.startSeconds > cursor + minKeep) {
      keep.push({ startSeconds: cursor, endSeconds: Math.min(s.startSeconds, duration) });
    }
    cursor = Math.max(cursor, s.endSeconds);
  }
  if (duration > cursor + minKeep) keep.push({ startSeconds: cursor, endSeconds: duration });
  return keep;
}

export function parseSilencedetect(stderr: string): SilenceRange[] {
  const starts: number[] = [];
  const ranges: SilenceRange[] = [];
  const startRe = /silence_start:\s*([0-9.]+)/g;
  const endRe = /silence_end:\s*([0-9.]+)/g;
  let m: RegExpExecArray | null;
  while ((m = startRe.exec(stderr))) starts.push(Number(m[1]));
  const ends: number[] = [];
  while ((m = endRe.exec(stderr))) ends.push(Number(m[1]));
  const n = Math.min(starts.length, ends.length);
  for (let i = 0; i < n; i++) {
    const start = starts[i]!;
    const end = ends[i]!;
    if (end > start) ranges.push({ startSeconds: start, endSeconds: end });
  }
  return ranges;
}

export async function detectSilence(absolutePath: string, noiseDb = -30, minDuration = 0.4): Promise<SilenceRange[]> {
  const { stderr } = await runFfmpeg([
    '-hide_banner',
    '-i',
    absolutePath,
    '-af',
    `silencedetect=noise=${noiseDb}dB:d=${minDuration}`,
    '-f',
    'null',
    '-',
  ]);
  return parseSilencedetect(stderr);
}

export async function extractFrameSamples(
  absolutePath: string,
  outDir: string,
  durationSeconds: number,
  fps = 1,
): Promise<{ timeSeconds: number; absolutePath: string }[]> {
  await fs.mkdir(outDir, { recursive: true });
  const pattern = join(outDir, 'frame-%04d.jpg');
  await runFfmpeg(['-y', '-i', absolutePath, '-vf', `fps=${fps},scale=640:-2`, '-q:v', '5', pattern]);
  const files = (await fs.readdir(outDir)).filter((f) => f.endsWith('.jpg')).sort();
  return files.map((f, i) => ({
    timeSeconds: Math.min(durationSeconds, i / fps),
    absolutePath: join(outDir, f),
  }));
}

export async function buildMediaIndex(input: {
  assetId: string;
  absolutePath: string;
  cacheDir: string;
  thumbFps?: number;
}): Promise<MediaIndex> {
  const probe = await probeMedia(input.absolutePath);
  const duration = probe.durationSeconds ?? 0;
  const silenceRanges = duration > 0 && probe.kind !== 'IMAGE' ? await detectSilence(input.absolutePath) : [];
  const keepRanges = duration > 0 ? invertSilence(duration, silenceRanges) : [];
  const framesDir = join(input.cacheDir, input.assetId, 'frames');
  const frames =
    probe.kind === 'VIDEO' && duration > 0
      ? await extractFrameSamples(input.absolutePath, framesDir, duration, input.thumbFps ?? 1)
      : [];

  const index: MediaIndex = {
    version: 1,
    assetId: input.assetId,
    absolutePath: input.absolutePath,
    durationSeconds: duration,
    width: probe.width,
    height: probe.height,
    frameRate: probe.frameRate,
    codec: probe.codec,
    silenceRanges,
    keepRanges,
    frames,
    indexedAt: new Date().toISOString(),
    isMockTranscript: true,
  };
  await fs.mkdir(join(input.cacheDir, input.assetId), { recursive: true });
  await fs.writeFile(join(input.cacheDir, input.assetId, 'index.json'), JSON.stringify(index, null, 2), 'utf8');
  return index;
}

export async function readMediaIndex(cacheDir: string, assetId: string): Promise<MediaIndex | null> {
  try {
    const raw = await fs.readFile(join(cacheDir, assetId, 'index.json'), 'utf8');
    return JSON.parse(raw) as MediaIndex;
  } catch {
    return null;
  }
}
