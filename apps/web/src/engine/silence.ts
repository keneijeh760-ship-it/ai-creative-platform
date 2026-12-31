export interface Range {
  startSeconds: number;
  endSeconds: number;
}

/** Same settings as the desktop index, so "Remove the silences" finds the same pauses. */
const NOISE_DB = -30;
const MIN_SILENCE_SECONDS = 0.4;
const MIN_KEEP_SECONDS = 0.35;
const PEAKS_PER_SECOND = 50;
const MAX_PEAKS = 4_000;

export interface AudioAnalysis {
  durationSeconds: number;
  peaks: number[];
  silenceRanges: Range[];
}

/** Reads a whole soundtrack once, in order, and keeps only peaks and pauses. */
export class AudioAnalyser {
  private readonly fine: number[] = [];
  private readonly silence: Range[] = [];
  private quietSince: number | null = 0;

  private readonly noise: number;

  constructor(
    private readonly sampleRate: number,
    noiseDb = NOISE_DB,
  ) {
    this.noise = Math.pow(10, noiseDb / 20);
  }

  /** `start` is the position of the first frame in seconds. Time that no block covers counts as silence. */
  add(channels: Float32Array[], start: number): void {
    const frames = channels[0]?.length ?? 0;
    const first = Math.round(start * this.sampleRate);
    for (let i = 0; i < frames; i++) {
      let level = 0;
      let sum = 0;
      for (const channel of channels) {
        const value = channel[i]!;
        level = Math.max(level, Math.abs(value));
        sum += value;
      }
      const at = first + i;
      if (at < 0) continue;
      const slot = Math.floor((at * PEAKS_PER_SECOND) / this.sampleRate);
      this.fine[slot] = Math.max(this.fine[slot] ?? 0, Math.abs(sum) / channels.length);
      if (level > this.noise) {
        this.closeSilence(at / this.sampleRate);
        this.quietSince = null;
      } else this.quietSince ??= at / this.sampleRate;
    }
  }

  finish(durationSeconds: number): AudioAnalysis {
    this.closeSilence(durationSeconds);
    const total = Math.max(1, Math.round(durationSeconds * PEAKS_PER_SECOND));
    const count = Math.min(MAX_PEAKS, total);
    const peaks = Array.from({ length: count }, (_, i) => {
      const from = Math.floor((i * total) / count);
      const to = Math.max(from + 1, Math.floor(((i + 1) * total) / count));
      let max = 0;
      for (let j = from; j < to; j++) max = Math.max(max, this.fine[j] ?? 0);
      return Math.round(Math.min(1, max) * 1000) / 1000;
    });
    return { durationSeconds, peaks, silenceRanges: this.silence };
  }

  private closeSilence(end: number): void {
    if (this.quietSince !== null && end - this.quietSince >= MIN_SILENCE_SECONDS)
      this.silence.push({ startSeconds: this.quietSince, endSeconds: end });
  }
}

/** What is left between the pauses, without slivers too short to be a phrase. */
export function keepRanges(duration: number, silence: Range[]): Range[] {
  const keep: Range[] = [];
  let cursor = 0;
  for (const range of silence) {
    if (range.startSeconds > cursor + MIN_KEEP_SECONDS)
      keep.push({ startSeconds: cursor, endSeconds: Math.min(range.startSeconds, duration) });
    cursor = Math.max(cursor, range.endSeconds);
  }
  if (duration > cursor + MIN_KEEP_SECONDS) keep.push({ startSeconds: cursor, endSeconds: duration });
  return keep;
}
