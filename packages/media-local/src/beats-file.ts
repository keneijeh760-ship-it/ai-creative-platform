import { BEAT_RATE, BeatFinder, type Beats, MAX_BEAT_SECONDS } from './beats';
import { runBinary } from './ffmpeg';

/** Null when the soundtrack has no steady beat. */
export async function findBeats(absolutePath: string, opts: { signal?: AbortSignal } = {}): Promise<Beats | null> {
  const finder = new BeatFinder(BEAT_RATE);
  let carry: Buffer = Buffer.alloc(0);
  await runBinary(
    'ffmpeg',
    [
      ...['-v', 'error', '-nostdin', '-t', String(MAX_BEAT_SECONDS), '-i', absolutePath, '-map', '0:a:0'],
      ...['-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(BEAT_RATE), '-f', 's16le', 'pipe:1'],
    ],
    {
      signal: opts.signal,
      onStdout: (chunk) => {
        const data = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
        const count = Math.floor(data.length / 2);
        finder.add([Float32Array.from({ length: count }, (_, i) => data.readInt16LE(i * 2) / 32_768)]);
        carry = Buffer.from(data.subarray(count * 2));
      },
    },
  );
  return finder.finish();
}
