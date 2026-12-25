import { runBinary } from './ffmpeg';
import { probeMedia } from './probe';

const SAMPLE_RATE = 8_000;
const PEAKS_PER_SECOND = 50;
export const MAX_WAVEFORM_PEAKS = 4_000;

export interface WaveformPeaks {
  durationSeconds: number;
  /** Peak amplitude 0..1, evenly spaced over the whole source. */
  peaks: number[];
}

/** Null when the file has no audio stream. Samples are reduced while streaming, so long files stay cheap in memory. */
export async function extractWaveform(
  absolutePath: string,
  opts: { signal?: AbortSignal } = {},
): Promise<WaveformPeaks | null> {
  const probe = await probeMedia(absolutePath, opts);
  if (!probe.hasAudio) return null;
  const perPeak = SAMPLE_RATE / PEAKS_PER_SECOND;
  const fine: number[] = [];
  let peak = 0;
  let filled = 0;
  let carry: Buffer = Buffer.alloc(0);
  const args = [
    '-v',
    'error',
    '-nostdin',
    '-i',
    absolutePath,
    '-map',
    '0:a:0',
    '-af',
    'aresample=async=1:first_pts=0',
  ];
  await runBinary('ffmpeg', [...args, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 's16le', 'pipe:1'], {
    signal: opts.signal,
    onStdout: (chunk) => {
      const data = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
      const end = data.length - (data.length % 2);
      for (let i = 0; i < end; i += 2) {
        const level = Math.abs(data.readInt16LE(i));
        if (level > peak) peak = level;
        if (++filled === perPeak) {
          fine.push(peak);
          peak = 0;
          filled = 0;
        }
      }
      carry = Buffer.from(data.subarray(end));
    },
  });
  if (filled > 0) fine.push(peak);
  const durationSeconds = Math.max(probe.durationSeconds ?? 0, fine.length / PEAKS_PER_SECOND);
  const total = Math.max(1, Math.round(durationSeconds * PEAKS_PER_SECOND));
  const count = Math.min(MAX_WAVEFORM_PEAKS, total);
  const peaks = Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * total) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * total) / count));
    let max = 0;
    for (let j = from; j < to; j++) max = Math.max(max, fine[j] ?? 0);
    return Math.round((max / 32_768) * 1000) / 1000;
  });
  return { durationSeconds, peaks };
}
