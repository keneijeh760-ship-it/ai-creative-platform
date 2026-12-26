import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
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

/** Pass the source duration to close a silence that runs to the end of the file. */
export function parseSilencedetect(stderr: string, durationSeconds?: number): SilenceRange[] {
  const ranges: SilenceRange[] = [];
  let start: number | null = null;
  for (const match of stderr.matchAll(/silence_(start|end):\s*(-?[0-9.]+(?:e-?\d+)?)/g)) {
    // FFmpeg reports slightly negative starts for files that open silent.
    const value = Math.max(0, Number(match[2]));
    if (match[1] === 'start') start = value;
    else if (start !== null) {
      if (value > start) ranges.push({ startSeconds: start, endSeconds: value });
      start = null;
    }
  }
  if (start !== null && durationSeconds !== undefined && durationSeconds > start) ranges.push({ startSeconds: start, endSeconds: durationSeconds });
  return ranges;
}

export async function detectSilence(
  absolutePath: string,
  noiseDb = -30,
  minDuration = 0.4,
  opts: { signal?: AbortSignal; durationSeconds?: number } = {},
): Promise<SilenceRange[]> {
  const filter = `silencedetect=noise=${noiseDb}dB:d=${minDuration}`;
  const { stderr } = await runFfmpeg(['-i', absolutePath, '-map', '0:a:0', '-af', filter, '-f', 'null', '-'], { signal: opts.signal });
  return parseSilencedetect(stderr, opts.durationSeconds);
}

export const MAX_INDEX_FRAMES = 60;
/** Up to here one decode pass is cheaper than seeking to every sample. */
const SINGLE_PASS_SECONDS = 90;
const SEEK_CONCURRENCY = 3;
const FRAME_ARGS = ['-map', '0:v:0', '-an', '-q:v', '5'];
const FRAME_SCALE = "scale='min(640,iw)':-2";

/** Frames spread evenly over the whole source, at most `fps` per second and never more than `maxFrames`. */
export async function extractFrameSamples(
  absolutePath: string,
  outDir: string,
  durationSeconds: number,
  fps = 1,
  opts: { signal?: AbortSignal; maxFrames?: number } = {},
): Promise<{ timeSeconds: number; absolutePath: string }[]> {
  const maxFrames = opts.maxFrames ?? MAX_INDEX_FRAMES;
  // Whole milliseconds, so the filter rate and the reported times agree exactly.
  const stepMs = Math.ceil(Math.max(1 / fps, durationSeconds / maxFrames) * 1000);
  const count = Math.min(maxFrames, Math.max(1, Math.ceil((durationSeconds * 1000) / stepMs)));
  await fs.rm(outDir, { recursive: true, force: true });
  await fs.mkdir(outDir, { recursive: true });
  const fileAt = (i: number) => join(outDir, `frame-${String(i + 1).padStart(4, '0')}.jpg`);
  if (durationSeconds <= SINGLE_PASS_SECONDS) {
    // round=up shows the frame on screen at each sample time; the default would show one from half a step later.
    const filter = `fps=1000/${stepMs}:round=up:start_time=0,${FRAME_SCALE}`;
    const output = ['-frames:v', String(count), join(outDir, 'frame-%04d.jpg')];
    await runFfmpeg(['-y', '-i', absolutePath, ...FRAME_ARGS, '-vf', filter, ...output], { signal: opts.signal });
  } else {
    let next = 0;
    const worker = async () => {
      while (next < count) {
        const i = next++;
        const seek = ((i * stepMs) / 1000).toFixed(3);
        const output = ['-vf', FRAME_SCALE, '-frames:v', '1', fileAt(i)];
        await runFfmpeg(['-y', '-ss', seek, '-i', absolutePath, ...FRAME_ARGS, ...output], { signal: opts.signal });
      }
    };
    await Promise.all(Array.from({ length: SEEK_CONCURRENCY }, worker));
  }
  const files = new Set(await fs.readdir(outDir));
  return Array.from({ length: count }, (_, i) => ({ timeSeconds: (i * stepMs) / 1000, absolutePath: fileAt(i) })).filter((frame) =>
    files.has(basename(frame.absolutePath)),
  );
}

export async function buildMediaIndex(input: {
  assetId: string;
  absolutePath: string;
  cacheDir: string;
  thumbFps?: number;
  signal?: AbortSignal;
}): Promise<MediaIndex> {
  const { signal } = input;
  const probe = await probeMedia(input.absolutePath, { signal });
  const duration = probe.durationSeconds ?? 0;
  const silenceRanges = duration > 0 && probe.hasAudio ? await detectSilence(input.absolutePath, -30, 0.4, { signal, durationSeconds: duration }) : [];
  const keepRanges = duration > 0 ? invertSilence(duration, silenceRanges) : [];
  const framesDir = join(input.cacheDir, input.assetId, 'frames');
  const frames =
    probe.kind === 'VIDEO' && duration > 0
      ? await extractFrameSamples(input.absolutePath, framesDir, duration, input.thumbFps ?? 1, { signal })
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
    hasAudio: probe.hasAudio,
    indexedAt: new Date().toISOString(),
    isMockTranscript: true,
  };
  await fs.mkdir(join(input.cacheDir, input.assetId), { recursive: true });
  const target = join(input.cacheDir, input.assetId, 'index.json');
  await fs.writeFile(`${target}.tmp`, JSON.stringify(index, null, 2), 'utf8');
  await fs.rename(`${target}.tmp`, target);
  return index;
}

export async function readMediaIndex(cacheDir: string, assetId: string): Promise<MediaIndex | null> {
  try {
    const raw = await fs.readFile(join(cacheDir, assetId, 'index.json'), 'utf8');
    const index = JSON.parse(raw) as MediaIndex;
    // Indexes from before audio detection can hold misaligned silences and unevenly sampled frames. Build a new one.
    return typeof index.hasAudio === 'boolean' && Array.isArray(index.frames) ? index : null;
  } catch {
    return null;
  }
}
