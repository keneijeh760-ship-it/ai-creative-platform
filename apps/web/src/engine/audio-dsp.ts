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

type Stereo = [Float32Array, Float32Array];
/** Half the length of a piece, and how far a piece may be moved to fit the one before it. */
const HOP = 1024;
const SEEK = 512;

/**
 * Plays sound faster or slower and keeps its pitch (WSOLA): short pieces are taken from the source at the new speed, each
 * one moved a little to where its wave continues the piece before it, and faded into each other.
 */
export class TimeStretch {
  private left = new Float32Array(0);
  private right = new Float32Array(0);
  /** The source sample that the first value above holds. */
  private base = -HOP - SEEK;
  private piece = 0;
  private from = -HOP;
  private ready: Stereo = [new Float32Array(0), new Float32Array(0)];

  constructor(
    private readonly speed: number,
    /** Source samples in order, at the output rate. Called with each start where the call before it ended. */
    private readonly read: (from: number, count: number) => Promise<Stereo>,
  ) {}

  async next(count: number): Promise<Stereo> {
    const parts: Stereo[] = [this.ready];
    let have = this.ready[0].length;
    while (have < count) {
      parts.push(await this.advance());
      have += HOP;
    }
    const joined = [0, 1].map((side) => {
      const all = new Float32Array(have);
      let at = 0;
      for (const part of parts) {
        all.set(part[side]!, at);
        at += part[side]!.length;
      }
      return all;
    }) as Stereo;
    this.ready = [joined[0].slice(count), joined[1].slice(count)];
    return [joined[0].subarray(0, count), joined[1].subarray(0, count)];
  }

  /** The end of one piece, fading into the start of the next. */
  private async advance(): Promise<Stereo> {
    const goal = Math.round((this.piece + 1) * HOP * this.speed) - HOP;
    const natural = this.from + HOP;
    await this.fill(Math.max(goal + SEEK, natural) + 2 * HOP + 4);
    const next = this.best(natural, goal);
    const out: Stereo = [new Float32Array(HOP), new Float32Array(HOP)];
    for (const [source, target] of [[this.left, out[0]], [this.right, out[1]]] as const)
      for (let i = 0; i < HOP; i++) {
        const fade = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / HOP);
        target[i] = source[natural - this.base + i]! * (1 - fade) + source[next - this.base + i]! * fade;
      }
    this.piece += 1;
    this.from = next;
    const spent = Math.min(next + HOP, Math.round((this.piece + 1) * HOP * this.speed) - HOP - SEEK) - this.base;
    if (spent > 0) {
      this.left = this.left.slice(spent);
      this.right = this.right.slice(spent);
      this.base += spent;
    }
    return out;
  }

  private async fill(until: number): Promise<void> {
    const end = this.base + this.left.length;
    if (until <= end) return;
    const [left, right] = await this.read(end, until - end);
    const grow = (old: Float32Array, add: Float32Array) => {
      const grown = new Float32Array(old.length + add.length);
      grown.set(old);
      grown.set(add, old.length);
      return grown;
    };
    this.left = grow(this.left, left);
    this.right = grow(this.right, right);
  }

  /** The start near `goal` whose wave looks most like the one at `natural`. */
  private best(natural: number, goal: number): number {
    const { left, right, base } = this;
    const like = (at: number, step: number) => {
      let product = 0;
      let energy = 1e-9;
      for (let i = 0; i < HOP; i += step) {
        const value = left[at - base + i]! + right[at - base + i]!;
        product += value * (left[natural - base + i]! + right[natural - base + i]!);
        energy += value * value;
      }
      return product / Math.sqrt(energy);
    };
    const search = (from: number, to: number, stride: number, step: number, start: number) => {
      let found = start;
      let score = like(start, step) + 1e-9;
      for (let at = from; at <= to; at += stride) {
        const value = like(at, step);
        if (value > score) [found, score] = [at, value];
      }
      return found;
    };
    const near = search(goal - SEEK, goal + SEEK, 8, 8, goal);
    return search(Math.max(goal - SEEK, near - 8), Math.min(goal + SEEK, near + 8), 1, 2, near);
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
