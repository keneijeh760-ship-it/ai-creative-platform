import { Fft } from './fft';

/** Longer files would take too much memory in a browser. */
export const MAX_CLEAN_SECONDS = 3600;
/** The noise that is left, as a share. Taking out all of it makes a voice sound as if it was under water. */
const FLOOR = 0.1;
/** Seconds before and after a moment in which the quietest sound counts as noise. Longer than most words. */
const REACH = 1.2;
const SMOOTH = 0.8;
/** The quietest moments of a noise are below its average. This makes up for it. */
const BIAS = 1.9;
/** How much the decision for the moment before counts. Keeps single pitches from chirping. */
const STEADY = 0.96;

interface Frame {
  re: Float64Array[];
  im: Float64Array[];
  power: Float64Array;
  block: number;
}

/**
 * Takes steady noise, such as a fan, hiss or hum, out of a voice. For each pitch the quietest moments around it show how
 * loud the noise is; what does not rise above that is turned down (minimum statistics with a Wiener filter). Both apps
 * use this one, so a cleaned file is the same in each. The result has as many frames as went in, at the same times.
 */
export class Denoiser {
  private readonly size: number;
  private readonly hop: number;
  private readonly bins: number;
  private readonly fft: Fft;
  private readonly shape: Float64Array;
  private readonly input: Float64Array[];
  private readonly tail: Float64Array[];
  private filled = 0;
  private readonly waiting: Frame[] = [];
  /** The quietest smoothed power of every pitch, for short pieces of time in a row. */
  private lows: { block: number; low: Float64Array }[] = [];
  private readonly smoothed: Float64Array;
  private readonly before: Float64Array;
  private readonly framesPerBlock: number;
  private readonly blocks: number;
  private frames = 0;
  private received = 0;
  private sent = 0;
  /** The first output frames belong to the time before the sound. */
  private skip: number;

  constructor(
    sampleRate: number,
    private readonly channels: number,
  ) {
    this.size = 2 ** Math.round(Math.log2(sampleRate * 0.0232));
    this.hop = this.size / 2;
    this.bins = this.size / 2 + 1;
    this.fft = new Fft(this.size);
    this.shape = Float64Array.from({ length: this.size }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / this.size));
    this.input = Array.from({ length: channels }, () => new Float64Array(this.size));
    this.tail = Array.from({ length: channels }, () => new Float64Array(this.size));
    this.smoothed = new Float64Array(this.bins).fill(-1);
    this.before = new Float64Array(this.bins);
    this.framesPerBlock = Math.max(1, Math.round((0.15 * sampleRate) / this.hop));
    this.blocks = Math.round(REACH / 0.15);
    this.skip = this.hop;
  }

  /** Takes any number of frames, and gives back those that are ready. */
  process(sound: Float32Array[]): Float32Array[] {
    const out = Array.from({ length: this.channels }, (): number[] => []);
    const count = sound[0]?.length ?? 0;
    this.received += count;
    for (let i = 0; i < count; i++) {
      for (let c = 0; c < this.channels; c++) this.input[c]![this.hop + this.filled] = sound[c]![i]!;
      if (++this.filled === this.hop) this.analyse(out);
    }
    return this.give(out);
  }

  flush(): Float32Array[] {
    const out = Array.from({ length: this.channels }, (): number[] => []);
    const left = () => this.received - this.sent - out[0]!.length;
    // Silence pushes the rest of the sound through.
    for (let i = 0; i < 2; i++) {
      for (const channel of this.input) channel.fill(0, this.hop + this.filled);
      this.analyse(out);
    }
    while (this.waiting.length > 0) this.finishFrame(this.waiting.shift()!, out);
    const count = left() + out[0]!.length;
    return this.give(out.map((channel) => channel.slice(0, count)));
  }

  private give(out: number[][]): Float32Array[] {
    this.sent += out[0]!.length;
    return out.map((channel) => Float32Array.from(channel));
  }

  private analyse(out: number[][]): void {
    const { size, hop, bins } = this;
    const frame: Frame = { re: [], im: [], power: new Float64Array(bins), block: Math.floor(this.frames / this.framesPerBlock) };
    this.frames++;
    for (const samples of this.input) {
      const re = new Float64Array(size);
      const im = new Float64Array(size);
      for (let i = 0; i < size; i++) re[i] = samples[i]! * this.shape[i]!;
      this.fft.forward(re, im);
      for (let bin = 0; bin < bins; bin++) frame.power[bin]! += (re[bin]! ** 2 + im[bin]! ** 2) / this.channels;
      frame.re.push(re);
      frame.im.push(im);
      samples.copyWithin(0, hop);
    }
    this.filled = 0;
    let last = this.lows[this.lows.length - 1];
    if (last?.block !== frame.block) this.lows.push((last = { block: frame.block, low: new Float64Array(bins).fill(Infinity) }));
    for (let bin = 0; bin < bins; bin++) {
      // Neighbouring pitches together tell more about the noise than one alone.
      const wide = (frame.power[Math.max(0, bin - 1)]! + 2 * frame.power[bin]! + frame.power[Math.min(bins - 1, bin + 1)]!) / 4;
      const old = this.smoothed[bin]!;
      const next = old < 0 ? wide : SMOOTH * old + (1 - SMOOTH) * wide;
      this.smoothed[bin] = next;
      if (next < last.low[bin]!) last.low[bin] = next;
    }
    this.waiting.push(frame);
    while (this.waiting.length > 0 && this.waiting[0]!.block < frame.block - this.blocks) this.finishFrame(this.waiting.shift()!, out);
  }

  private finishFrame(frame: Frame, out: number[][]): void {
    const { size, hop, bins } = this;
    while (this.lows.length > 0 && this.lows[0]!.block < frame.block - this.blocks) this.lows.shift();
    const gains = new Float64Array(bins);
    for (let bin = 0; bin < bins; bin++) {
      let noise = Infinity;
      for (const { low } of this.lows) if (low[bin]! < noise) noise = low[bin]!;
      noise = noise * BIAS + 1e-12;
      const over = frame.power[bin]! / noise;
      const voice = STEADY * (this.before[bin]! / noise) + (1 - STEADY) * Math.max(0, over - 1);
      const gain = voice / (1 + voice);
      this.before[bin] = gain * gain * frame.power[bin]!;
      gains[bin] = FLOOR + (1 - FLOOR) * gain;
    }
    for (let c = 0; c < this.channels; c++) {
      const re = frame.re[c]!;
      const im = frame.im[c]!;
      for (let bin = 0; bin < bins; bin++) {
        re[bin]! *= gains[bin]!;
        im[bin]! *= gains[bin]!;
        if (bin > 0 && bin < size / 2) {
          re[size - bin]! *= gains[bin]!;
          im[size - bin]! *= gains[bin]!;
        }
      }
      this.fft.inverse(re, im);
      const tail = this.tail[c]!;
      for (let i = 0; i < size; i++) tail[i]! += re[i]! * this.shape[i]!;
      if (this.skip === 0) for (let i = 0; i < hop; i++) out[c]!.push(tail[i]!);
      tail.copyWithin(0, hop);
      tail.fill(0, hop);
    }
    this.skip = 0;
  }
}
