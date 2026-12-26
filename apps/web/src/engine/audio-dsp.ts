export const OUTPUT_RATE = 48_000;

const HALF_TAPS = 16;
const PHASES = 512;

function kernel(cutoff: number, half: number): Float32Array {
  // One extra phase so interpolation between phases never reads past the end.
  const table = new Float32Array((PHASES + 1) * half * 2);
  for (let phase = 0; phase <= PHASES; phase++) {
    let sum = 0;
    const row = phase * half * 2;
    for (let tap = 0; tap < half * 2; tap++) {
      const x = tap - half + 1 - phase / PHASES;
      const angle = Math.PI * x * cutoff;
      const sinc = Math.abs(x) < 1e-9 ? 1 : Math.sin(angle) / angle;
      const window = Math.abs(x) >= half ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * x) / half) + 0.08 * Math.cos((2 * Math.PI * x) / half);
      table[row + tap] = sinc * window;
      sum += sinc * window;
    }
    for (let tap = 0; tap < half * 2; tap++) table[row + tap]! /= sum;
  }
  return table;
}

/** Windowed-sinc conversion to 48 kHz. Works from absolute positions, so consecutive blocks join without a seam. */
export class Resampler {
  readonly margin: number;
  private readonly table: Float32Array | null;

  constructor(private readonly sourceRate: number) {
    const cutoff = Math.min(1, OUTPUT_RATE / sourceRate);
    this.margin = Math.ceil(HALF_TAPS / cutoff);
    this.table = kernel(cutoff, this.margin);
  }

  /**
   * Adds `count` output frames to `out` from `offset`. `position` is where the first one falls in the source, in source
   * frames, and `base` is the source frame `input[0]` holds.
   */
  mix(input: Float32Array, base: number, position: number, out: Float32Array, offset: number, count: number, gain: (index: number) => number): void {
    const step = this.sourceRate / OUTPUT_RATE;
    const table = this.table!;
    const taps = this.margin * 2;
    const exact = step === 1 && Math.abs(position - Math.round(position)) < 1e-4;
    const start = exact ? Math.round(position) : position;
    for (let i = 0; i < count; i++) {
      const at = start + i * step;
      if (exact) {
        out[offset + i]! += (input[at - base] ?? 0) * gain(i);
        continue;
      }
      const whole = Math.floor(at);
      const phase = (at - whole) * PHASES;
      const row = Math.floor(phase);
      const blend = phase - row;
      const a = row * taps;
      const b = a + taps;
      const first = whole - this.margin + 1 - base;
      let sum = 0;
      for (let tap = 0; tap < taps; tap++) {
        const value = input[first + tap];
        if (value) sum += value * (table[a + tap]! * (1 - blend) + table[b + tap]! * blend);
      }
      out[offset + i]! += sum * gain(i);
    }
  }
}

/** Stereo from any layout. Mono plays at full level on both sides, as it does in the preview. */
export function toStereo(channels: Float32Array[]): [Float32Array, Float32Array] {
  const [left, right, centre, , leftBack, rightBack] = channels;
  if (!left) return [new Float32Array(0), new Float32Array(0)];
  if (!right) return [left, left];
  if (channels.length < 6) return [left, right];
  const fold = (side: Float32Array, back: Float32Array) =>
    side.map((value, i) => value + Math.SQRT1_2 * (centre![i]! + back[i]!));
  return [fold(left, leftBack!), fold(right, rightBack!)];
}

const LIMIT = 0.97;
const LOOKAHEAD = 240;
const RELEASE = 1 - Math.exp(-1 / (0.05 * OUTPUT_RATE));

/** Turns down only what would clip, starting 5 ms early so the change is not heard as a click. */
export class Limiter {
  private left = new Float32Array(LOOKAHEAD);
  private right = new Float32Array(LOOKAHEAD);
  private gain = 1;

  /** Returns as many frames as it was given, delayed by the lookahead. Call `flush` for the rest. */
  process(left: Float32Array, right: Float32Array): [Float32Array, Float32Array] {
    const joined = (a: Float32Array, b: Float32Array) => {
      const next = new Float32Array(a.length + b.length);
      next.set(a);
      next.set(b, a.length);
      return next;
    };
    const l = joined(this.left, left);
    const r = joined(this.right, right);
    const count = left.length;
    const wanted = new Float32Array(l.length);
    for (let i = 0; i < l.length; i++) wanted[i] = Math.min(1, LIMIT / Math.max(LIMIT, Math.abs(l[i]!), Math.abs(r[i]!)));
    // The lowest gain needed at each moment, sloping down towards every peak ahead.
    for (let i = l.length - 2; i >= 0; i--) wanted[i] = Math.min(wanted[i]!, wanted[i + 1]! + 1 / LOOKAHEAD);
    const outLeft = new Float32Array(count);
    const outRight = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.gain = Math.min(wanted[i]!, this.gain + (1 - this.gain) * RELEASE);
      outLeft[i] = l[i]! * this.gain;
      outRight[i] = r[i]! * this.gain;
    }
    this.left = l.slice(count);
    this.right = r.slice(count);
    return [outLeft, outRight];
  }

  flush(): [Float32Array, Float32Array] {
    return this.process(new Float32Array(LOOKAHEAD), new Float32Array(LOOKAHEAD));
  }

  static readonly delay = LOOKAHEAD;
}
