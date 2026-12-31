import { Fft } from './fft';
import { Resampler } from './resample';

/**
 * Takes the voice out of music, or the music away from a voice, with the two networks of Spleeter. Both apps run this
 * same code. Nothing here reads files: `models/split` has the networks and what runs them.
 */

/** What stays of a sound. */
export type SplitPart = 'voice' | 'music';
export const MAX_SPLIT_SECONDS = 1200;
/** The rate the networks were made for. */
export const SPLIT_RATE = 44_100;
const SIZE = 4096;
const HOP = SIZE / 4;
const BINS = SIZE / 2 + 1;
/** What one network gets at once: about 12 seconds, up to 11 kHz, for two channels. */
export const SPLIT_FRAMES = 512;
export const SPLIT_BINS = 1024;
/** The highest bins the networks see speak for everything above them. */
const TOP = 200;
/** Four windows lie over each sample, and their squares always add up to this. */
const OVERLAP = 1.5;

/** How loud each frequency is, as two channels of SPLIT_FRAMES rows of SPLIT_BINS. Gives back the same for each part. */
export type SplitNetworks = (levels: Float32Array) => Promise<Record<SplitPart, Float32Array>>;

/** Whatever runs a network. The type of `ort.wasm.bundle.min.mjs`, as far as it is used here. */
export interface NetworkRunner {
  Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => { readonly data: unknown };
  InferenceSession: {
    create(model: Uint8Array, options?: { executionProviders?: string[] }): Promise<{
      readonly inputNames: readonly string[];
      readonly outputNames: readonly string[];
      run(inputs: Record<string, { readonly data: unknown }>): Promise<Record<string, { readonly data: unknown }>>;
    }>;
  };
  env: { wasm: { numThreads: number; wasmBinary?: ArrayBuffer | Uint8Array } };
}

export async function openNetworks(runner: NetworkRunner, files: { program: Uint8Array; voice: Uint8Array; music: Uint8Array }): Promise<SplitNetworks> {
  runner.env.wasm.numThreads = 1;
  runner.env.wasm.wasmBinary = files.program;
  const open = (model: Uint8Array) => runner.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const [voice, music] = [await open(files.voice), await open(files.music)];
  return async (levels) => {
    const input = new runner.Tensor('float32', levels, [2, 1, SPLIT_FRAMES, SPLIT_BINS]);
    const run = async (network: typeof voice) => (await network.run({ [network.inputNames[0]!]: input }))[network.outputNames[0]!]!.data as Float32Array;
    return { voice: await run(voice), music: await run(music) };
  };
}

/** Keeps one part of a sound at SPLIT_RATE. What comes out is as long as what went in, a few seconds later. */
export class Splitter {
  private readonly fft = new Fft(SIZE);
  private readonly window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  /** Left and right in one row, as the real and the imaginary part of one transform. A window of silence comes first. */
  private input = new Float32Array(2 * SIZE);
  private inputFrames = SIZE;
  private tail = new Float64Array(2 * SIZE);
  /** Of what comes out, still to leave out: the silence at the start. */
  private skip = SIZE;
  private received = 0;
  private given = 0;

  constructor(
    private readonly channels: number,
    private readonly keep: SplitPart,
    private readonly networks: SplitNetworks,
  ) {}

  async process(sound: Float32Array[]): Promise<Float32Array[]> {
    const count = sound[0]?.length ?? 0;
    this.received += count;
    this.add(sound, count);
    return this.work(false);
  }

  async flush(): Promise<Float32Array[]> {
    this.add([], SIZE);
    return this.work(true);
  }

  private add(sound: Float32Array[], count: number): void {
    const need = 2 * (this.inputFrames + count);
    if (need > this.input.length) {
      const grown = new Float32Array(Math.max(need, this.input.length * 2));
      grown.set(this.input.subarray(0, 2 * this.inputFrames));
      this.input = grown;
    }
    for (let c = 0; c < 2; c++) {
      const from = sound[c] ?? sound[0];
      for (let i = 0; i < count; i++) this.input[2 * (this.inputFrames + i) + c] = from?.[i] ?? 0;
    }
    this.inputFrames += count;
  }

  private async work(last: boolean): Promise<Float32Array[]> {
    const parts: Float32Array[][] = [];
    for (;;) {
      const ready = Math.floor((this.inputFrames - SIZE) / HOP) + 1;
      if (ready < (last ? 1 : SPLIT_FRAMES)) break;
      const count = Math.min(ready, SPLIT_FRAMES);
      parts.push(this.trim(await this.group(count)));
      this.input.copyWithin(0, 2 * count * HOP, 2 * this.inputFrames);
      this.inputFrames -= count * HOP;
    }
    const length = parts.reduce((sum, part) => sum + part[0]!.length, 0);
    return Array.from({ length: this.channels }, (_, c) => {
      const all = new Float32Array(length);
      let at = 0;
      for (const part of parts) {
        all.set(part[c]!, at);
        at += part[c]!.length;
      }
      return all;
    });
  }

  private trim(sound: Float32Array[]): Float32Array[] {
    const from = Math.min(this.skip, sound[0]!.length);
    this.skip -= from;
    const to = Math.min(sound[0]!.length, from + this.received - this.given);
    this.given += to - from;
    return sound.map((channel) => channel.subarray(from, to));
  }

  private async group(count: number): Promise<Float32Array[]> {
    const re = Array.from({ length: count }, () => new Float64Array(SIZE));
    const im = Array.from({ length: count }, () => new Float64Array(SIZE));
    const levels = new Float32Array(2 * SPLIT_FRAMES * SPLIT_BINS);
    for (let t = 0; t < count; t++) {
      const [x, y] = [re[t]!, im[t]!];
      for (let i = 0; i < SIZE; i++) {
        x[i] = this.input[2 * (t * HOP + i)]! * this.window[i]!;
        y[i] = this.input[2 * (t * HOP + i) + 1]! * this.window[i]!;
      }
      this.fft.forward(x, y);
      for (let k = 0; k < SPLIT_BINS; k++) {
        const j = (SIZE - k) % SIZE;
        // The two channels, taken apart again by the symmetry of real sound.
        levels[t * SPLIT_BINS + k] = Math.hypot(x[k]! + x[j]!, y[k]! - y[j]!) / 2;
        levels[(SPLIT_FRAMES + t) * SPLIT_BINS + k] = Math.hypot(y[k]! + y[j]!, x[j]! - x[k]!) / 2;
      }
    }
    const found = await this.networks(levels);
    const [mine, other] = this.keep === 'voice' ? [found.voice, found.music] : [found.music, found.voice];
    const out = new Float64Array(2 * (count * HOP + SIZE));
    out.set(this.tail);
    const share = [new Float64Array(BINS), new Float64Array(BINS)];
    for (let t = 0; t < count; t++) {
      share.forEach((row, c) => {
        const at = (c * SPLIT_FRAMES + t) * SPLIT_BINS;
        let top = 0;
        for (let k = 0; k < SPLIT_BINS; k++) {
          const [a, b] = [mine[at + k]! ** 2, other[at + k]! ** 2];
          row[k] = (a + 5e-11) / (a + b + 1e-10);
          if (k >= SPLIT_BINS - TOP) top += row[k]!;
        }
        row.fill(top / TOP, SPLIT_BINS);
      });
      const [x, y] = [re[t]!, im[t]!];
      for (let k = 0; k < BINS; k++) {
        const j = (SIZE - k) % SIZE;
        const [xk, yk, xj, yj] = [x[k]!, y[k]!, x[j]!, y[j]!];
        const [left, right] = [share[0]![k]! / 2, share[1]![k]! / 2];
        const [leftRe, leftIm] = [(xk + xj) * left, (yk - yj) * left];
        const [rightRe, rightIm] = [(yk + yj) * right, (xj - xk) * right];
        x[k] = leftRe - rightIm;
        y[k] = leftIm + rightRe;
        x[j] = leftRe + rightIm;
        y[j] = rightRe - leftIm;
      }
      this.fft.inverse(x, y);
      for (let i = 0; i < SIZE; i++) {
        const weight = this.window[i]! / OVERLAP;
        out[2 * (t * HOP + i)]! += x[i]! * weight;
        out[2 * (t * HOP + i) + 1]! += y[i]! * weight;
      }
    }
    const done = count * HOP;
    this.tail = out.slice(2 * done);
    return Array.from({ length: this.channels }, (_, c) => Float32Array.from({ length: done }, (_, i) => (this.channels === 1 ? (out[2 * i]! + out[2 * i + 1]!) / 2 : out[2 * i + c]!)));
  }
}

/** Sound at any rate, block by block, at SPLIT_RATE. */
export class ToSplitRate {
  private readonly resampler: Resampler;
  private readonly step: number;
  private kept: Float32Array[];
  private base = 0;
  private received = 0;
  private given = 0;

  constructor(rate: number, channels: number) {
    this.resampler = new Resampler(rate, SPLIT_RATE);
    this.step = rate / SPLIT_RATE;
    this.kept = Array.from({ length: channels }, () => new Float32Array(0));
  }

  process(sound: Float32Array[]): Float32Array[] {
    if (this.step === 1) return sound;
    this.received += sound[0]!.length;
    this.kept = this.kept.map((old, c) => {
      const all = new Float32Array(old.length + sound[c]!.length);
      all.set(old);
      all.set(sound[c]!, old.length);
      return all;
    });
    return this.give(Math.floor((this.received - this.resampler.margin - 1) / this.step));
  }

  flush(): Float32Array[] {
    return this.step === 1 ? [] : this.give(Math.round(this.received / this.step));
  }

  private give(until: number): Float32Array[] {
    const count = Math.max(0, until - this.given);
    const position = this.given * this.step;
    const out = this.kept.map((channel) => {
      const made = new Float32Array(count);
      if (count > 0) this.resampler.mix(channel, this.base, position, made, 0, count, () => 1);
      return made;
    });
    this.given += count;
    const spent = Math.max(0, Math.floor(this.given * this.step) - this.resampler.margin - 1 - this.base);
    this.kept = this.kept.map((channel) => channel.slice(spent));
    this.base += spent;
    return out;
  }
}
