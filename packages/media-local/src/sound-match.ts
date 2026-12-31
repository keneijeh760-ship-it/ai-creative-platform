import { Fft } from './fft';

/** Finds where one recording lies in another by what they heard, for example a phone and a microphone in the same room. */

export const MATCH_RATE = 8000;
export const MAX_MATCH_SECONDS = 3600;
const HOP = 160;
const FRAME = 256;
const PER_SECOND = MATCH_RATE / HOP;
/** Edges of the bands in Hz. Phones and microphones differ most below and above them. */
const EDGES = [150, 300, 450, 650, 900, 1200, 1700, 2400, 3400];
const BANDS = EDGES.length - 1;
/** Two recordings have at least this much in common, or there is too little to be sure. */
const LEAST_SECONDS = 3;
const PLACES = 8;
const WINDOW = 16_384;
const WINDOWS = 15;
/** How far the rough place can be off, in samples. Noise and a slow rise move it by a tenth of a second and more. */
const REACH = 1600;

/** Collects a recording at MATCH_RATE, small enough to hold an hour. */
export class SoundPrint {
  private readonly blocks: Int16Array[] = [];
  length = 0;

  add(sound: Float32Array): void {
    this.length += sound.length;
    if (this.length > (MAX_MATCH_SECONDS + 1) * MATCH_RATE) throw new Error('This works for files of up to one hour. Split the file first.');
    this.blocks.push(Int16Array.from(sound, (value) => Math.max(-1, Math.min(1, value)) * 32767));
  }

  samples(): Int16Array {
    const all = new Int16Array(this.length);
    let at = 0;
    for (const block of this.blocks) {
      all.set(block, at);
      at += block.length;
    }
    return all;
  }
}

/** When each band gets louder, which survives a room, another microphone and automatic volume. */
async function onsets(sound: Int16Array, pause: () => Promise<void>): Promise<Float32Array[]> {
  const count = Math.max(0, Math.floor((sound.length - FRAME) / HOP) + 1);
  const fft = new Fft(FRAME);
  const hann = Float64Array.from({ length: FRAME }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME));
  const levels = Array.from({ length: BANDS }, () => new Float32Array(count));
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  const bins = EDGES.map((hz) => Math.round((hz * FRAME) / MATCH_RATE));
  for (let n = 0; n < count; n++) {
    if (n % 2000 === 0) await pause();
    for (let i = 0; i < FRAME; i++) re[i] = (sound[n * HOP + i]! / 32768) * hann[i]!;
    im.fill(0);
    fft.forward(re, im);
    for (let b = 0; b < BANDS; b++) {
      let sum = 1e-7;
      for (let k = bins[b]!; k < bins[b + 1]!; k++) sum += re[k]! ** 2 + im[k]! ** 2;
      levels[b]![n] = Math.log(sum);
    }
  }
  return levels.map((level) => {
    const out = level.map((value, n) => (n < 2 ? 0 : Math.min(4, Math.max(0, value - level[n - 2]!))));
    const mean = out.reduce((sum, value) => sum + value, 0) / Math.max(1, count);
    const spread = Math.sqrt(out.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, count));
    return out.map((value) => (spread > 1e-6 ? (value - mean) / spread : 0));
  });
}

/** Places where the onsets of `a` fall on those of `b`, best first, as frames of `b` at the start of `a`. */
async function roughPlaces(a: Float32Array[], b: Float32Array[], pause: () => Promise<void>): Promise<number[]> {
  const [n, m] = [a[0]!.length, b[0]!.length];
  const size = 2 ** Math.ceil(Math.log2(n + m));
  const fft = new Fft(size);
  const [sumRe, sumIm] = [new Float64Array(size), new Float64Array(size)];
  for (let band = 0; band < BANDS; band++) {
    await pause();
    const [aRe, aIm, bRe, bIm] = Array.from({ length: 4 }, () => new Float64Array(size)) as [Float64Array, Float64Array, Float64Array, Float64Array];
    aRe.set(a[band]!);
    bRe.set(b[band]!);
    fft.forward(aRe, aIm);
    await pause();
    fft.forward(bRe, bIm);
    for (let i = 0; i < size; i++) {
      sumRe[i]! += bRe[i]! * aRe[i]! + bIm[i]! * aIm[i]!;
      sumIm[i]! += bIm[i]! * aRe[i]! - bRe[i]! * aIm[i]!;
    }
  }
  fft.inverse(sumRe, sumIm);
  await pause();
  const least = Math.min(LEAST_SECONDS * PER_SECOND, 0.8 * Math.min(n, m));
  const found: { lag: number; score: number }[] = [];
  for (let lag = -(n - 1); lag < m; lag++) {
    const shared = Math.min(n, m - lag) - Math.max(0, -lag);
    if (shared < least) continue;
    const score = sumRe[(lag + size) % size]! / Math.sqrt(shared * BANDS);
    if (found.length === PLACES && score <= found[PLACES - 1]!.score) continue;
    const near = found.findIndex((other) => Math.abs(other.lag - lag) <= 5);
    if (near >= 0) {
      if (found[near]!.score >= score) continue;
      found.splice(near, 1);
    }
    found.push({ lag, score });
    found.sort((x, y) => y.score - x.score);
    found.length = Math.min(found.length, PLACES);
  }
  return found.map(({ lag }) => lag);
}

const loudnessOf = (sound: Int16Array, from: number, count: number): number => {
  let sum = 0;
  for (let i = from; i < from + count; i++) sum += sound[i]! ** 2;
  return Math.sqrt(sum / Math.max(1, count));
};

export interface SoundMatch {
  /** Where the first recording starts in the second, in seconds. Below zero when it started earlier. */
  offset: number;
  /** The share of moments that agree on it. */
  agreement: number;
}

/** Null when the two did not hear the same. `near` is the moment of `a` that has to fit best, as two devices never run equally fast. */
export async function matchSounds(a: Int16Array, b: Int16Array, near: number, pause: () => Promise<void> = async () => {}): Promise<SoundMatch | null> {
  if (Math.min(a.length, b.length) < WINDOW + 2 * REACH) return null;
  const places = await roughPlaces(await onsets(a, pause), await onsets(b, pause), pause);
  const fft = new Fft(WINDOW * 2);
  const low = Math.round((150 * fft.size) / MATCH_RATE);
  const high = Math.round((3400 * fft.size) / MATCH_RATE);
  const [quietA, quietB] = [Math.max(3, loudnessOf(a, 0, a.length) / 30), Math.max(3, loudnessOf(b, 0, b.length) / 30)];
  let best: SoundMatch | null = null;
  const tried = new Set<number>();
  for (let place = places.shift(); place !== undefined; place = places.shift()) {
    if (tried.has(place)) continue;
    tried.add(place);
    const shift = place * HOP;
    const from = Math.max(0, -shift);
    const last = Math.min(a.length, b.length - shift) - WINDOW;
    if (last < from) continue;
    const step = Math.max(WINDOW / 4, (last - from) / (WINDOWS - 1));
    const lags: { at: number; lag: number }[] = [];
    for (let at = from; at <= last + 1; at += step) {
      await pause();
      const start = Math.min(last, Math.round(at));
      if (loudnessOf(a, start, WINDOW) < quietA || loudnessOf(b, start + shift, WINDOW) < quietB) continue;
      const [aRe, aIm, bRe, bIm] = Array.from({ length: 4 }, () => new Float64Array(fft.size)) as [Float64Array, Float64Array, Float64Array, Float64Array];
      for (let i = 0; i < WINDOW; i++) {
        const weight = Math.sin((Math.PI * i) / WINDOW) ** 2;
        aRe[i] = a[start + i]! * weight;
        bRe[i] = b[start + shift + i]! * weight;
      }
      fft.forward(aRe, aIm);
      fft.forward(bRe, bIm);
      // Only when things happen counts, not how loud each frequency is: that differs between microphones.
      const [re, im] = [new Float64Array(fft.size), new Float64Array(fft.size)];
      for (let k = low; k < high; k++) {
        const x = bRe[k]! * aRe[k]! + bIm[k]! * aIm[k]!;
        const y = bIm[k]! * aRe[k]! - bRe[k]! * aIm[k]!;
        const size = Math.hypot(x, y) || 1;
        re[k] = x / size;
        im[k] = y / size;
      }
      fft.inverse(re, im);
      let [lag, most] = [0, 0];
      for (let l = -REACH; l <= REACH; l++) {
        const i = (l + fft.size) % fft.size;
        const value = Math.hypot(re[i]!, im[i]!);
        if (value > most) [lag, most] = [l, value];
      }
      lags.push({ at: start, lag });
    }
    if (lags.length < 3) continue;
    // Every moment votes. The clocks of two devices drift apart by up to one part in ten thousand.
    const agrees = (one: { at: number; lag: number }) => lags.filter((other) => Math.abs(other.lag - one.lag) <= 0.0015 * MATCH_RATE + Math.abs(other.at - one.at) * 1e-4);
    const votes = lags.map(agrees).sort((x, y) => y.length - x.length)[0]!;
    const agreement = votes.length / lags.length;
    // The windows overlap in short recordings, and then agree more easily.
    const needed = step < WINDOW ? 0.9 : 0.6;
    if (votes.length < 3 || agreement < needed || agreement <= (best?.agreement ?? 0)) continue;
    const closest = [...votes].sort((x, y) => Math.abs(x.at - near * MATCH_RATE) - Math.abs(y.at - near * MATCH_RATE)).slice(0, 3);
    const lag = closest.map((vote) => vote.lag).sort((x, y) => x - y)[1]!;
    // Near the edge it can be an echo, with the sound itself just out of reach. Look again from there.
    const again = place + Math.round(lag / HOP);
    if (Math.abs(lag) > REACH / 2 && !tried.has(again)) {
      places.unshift(again);
      continue;
    }
    best = { offset: (shift + lag) / MATCH_RATE, agreement };
    if (agreement > 0.9) break;
  }
  return best;
}
