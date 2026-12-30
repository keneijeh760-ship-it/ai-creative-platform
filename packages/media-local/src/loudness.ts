/** Loudness as ITU-R BS.1770 measures it, for both apps. No FFmpeg and no browser in here. */

export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** One filter over the samples of one channel, in order. */
export class SoundFilter {
  private z1 = 0;
  private z2 = 0;
  constructor(private readonly by: Biquad) {}
  next(value: number): number {
    const { b0, b1, b2, a1, a2 } = this.by;
    const out = b0 * value + this.z1;
    this.z1 = b1 * value - a1 * out + this.z2;
    this.z2 = b2 * value - a2 * out;
    return out;
  }
}

/** The two filters of the standard, for any sample rate. At 48 kHz they are the ones printed in it. */
function kWeighting(rate: number): [Biquad, Biquad] {
  const shelf = Math.tan((Math.PI * 1681.974450955533) / rate);
  const high = 10 ** (3.999843853973347 / 20);
  const middle = high ** 0.4996667741545416;
  const q = 0.7071752369554196;
  const a = 1 + shelf / q + shelf * shelf;
  const pass = Math.tan((Math.PI * 38.13547087602444) / rate);
  const passQ = 0.5003270373238773;
  const c = 1 + pass / passQ + pass * pass;
  return [
    {
      b0: (high + (middle * shelf) / q + shelf * shelf) / a,
      b1: (2 * (shelf * shelf - high)) / a,
      b2: (high - (middle * shelf) / q + shelf * shelf) / a,
      a1: (2 * (shelf * shelf - 1)) / a,
      a2: (1 - shelf / q + shelf * shelf) / a,
    },
    { b0: 1, b1: -2, b2: 1, a1: (2 * (pass * pass - 1)) / c, a2: (1 - pass / passQ + pass * pass) / c },
  ];
}

const OVER = 4;
const TAPS = 12;
/** Low-pass filters that give the three values between two samples. */
const BETWEEN = Array.from({ length: OVER - 1 }, (_, i) => {
  const row = Float64Array.from({ length: TAPS }, (_, tap) => {
    const x = tap - TAPS / 2 + 1 - (i + 1) / OVER;
    const sinc = Math.sin(Math.PI * x) / (Math.PI * x);
    return sinc * (0.5 + 0.5 * Math.cos((Math.PI * x) / (TAPS / 2)));
  });
  const sum = row.reduce((all, value) => all + value, 0);
  return row.map((value) => value / sum);
});

/**
 * The highest level at and after each sample, also between samples, where a player can still clip. The first value is
 * for the sample `delay` before the first one given.
 */
export class TruePeak {
  static readonly delay = TAPS / 2;
  private held = new Float32Array(TAPS - 1);

  /** Between samples it only looks where the result could be above `floor`. Elsewhere it gives the plain level. */
  next(sound: Float32Array, floor: number): Float32Array {
    const all = new Float32Array(TAPS - 1 + sound.length);
    all.set(this.held);
    all.set(sound, TAPS - 1);
    this.held = all.slice(sound.length);
    const out = new Float32Array(sound.length);
    let near = 0;
    for (let i = 0; i < all.length; i++) {
      // Waves between samples are never more than twice as high as the samples around them.
      if (Math.abs(all[i]!) * 2 > floor) near = TAPS;
      if (i < TAPS - 1) {
        near--;
        continue;
      }
      const from = i - TAPS + 1;
      let peak = Math.abs(all[from + TAPS / 2 - 1]!);
      if (near-- > 0)
        for (const row of BETWEEN) {
          let sum = 0;
          for (let tap = 0; tap < TAPS; tap++) sum += all[from + tap]! * row[tap]!;
          peak = Math.max(peak, Math.abs(sum));
        }
      out[from] = peak;
    }
    return out;
  }
}

export interface Loudness {
  /** Integrated loudness in LUFS. Null when there is nothing but silence. */
  lufs: number | null;
  /** True peak in dBTP, never below -120. */
  peakDb: number;
  /** Share of the time that is much quieter than the rest. Speech has pauses in it and music has hardly any. */
  pauses: number;
}

const PART_SECONDS = 0.1;
const decibels = (power: number) => -0.691 + 10 * Math.log10(power);

/** Integrated loudness and true peak. One channel counts twice, because it plays on both sides. */
export class LoudnessMeter {
  private readonly filters: [SoundFilter, SoundFilter][];
  private readonly peaks: TruePeak[];
  private readonly size: number;
  /** Power of each tenth of a second. */
  private readonly parts: number[] = [];
  private sum = 0;
  private filled = 0;
  private peak = 0;

  constructor(
    rate: number,
    private readonly channels: number,
  ) {
    const [shelf, pass] = kWeighting(rate);
    this.filters = Array.from({ length: channels }, () => [new SoundFilter(shelf), new SoundFilter(pass)]);
    this.peaks = Array.from({ length: channels }, () => new TruePeak());
    this.size = Math.round(rate * PART_SECONDS);
  }

  add(sound: Float32Array[]): void {
    const count = sound[0]?.length ?? 0;
    sound.forEach((channel, c) => this.raise(this.peaks[c]!.next(channel, this.peak)));
    const weight = this.channels === 1 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < this.channels; c++) {
        const value = sound[c]![i]!;
        const weighted = this.filters[c]![1].next(this.filters[c]![0].next(value));
        this.sum += weighted * weighted * weight;
      }
      if (++this.filled < this.size) continue;
      this.parts.push(this.sum / this.size);
      this.sum = 0;
      this.filled = 0;
    }
  }

  /** The loudness of every tenth of a second so far. */
  levels(): number[] {
    return this.parts.map((power) => decibels(power + 1e-12));
  }

  private raise(levels: Float32Array): void {
    for (const level of levels) if (level > this.peak) this.peak = level;
  }

  finish(): Loudness {
    // The last samples are still on their way through the peak filter.
    for (const peak of this.peaks) this.raise(peak.next(new Float32Array(TAPS), this.peak));
    const { parts } = this;
    // A clip shorter than one block counts as one block, or it would have no loudness at all.
    if (parts.length < 4 && this.filled > 0) parts.push(this.sum / this.filled);
    const wide = Math.min(4, parts.length);
    const blocks = Array.from({ length: wide === 0 ? 0 : parts.length - wide + 1 }, (_, i) => {
      let sum = 0;
      for (let j = i; j < i + wide; j++) sum += parts[j]!;
      return sum / wide;
    });
    const mean = (values: number[]) => values.reduce((all, value) => all + value, 0) / values.length;
    const loud = blocks.filter((power) => decibels(power) > -70);
    const peakDb = Math.max(-120, 20 * Math.log10(this.peak));
    if (loud.length === 0) return { lufs: null, peakDb, pauses: 1 };
    const gate = decibels(mean(loud)) - 10;
    const lufs = decibels(mean(loud.filter((power) => decibels(power) > gate)));
    return { lufs, peakDb, pauses: parts.filter((power) => decibels(power) < lufs - 10).length / parts.length };
  }
}
