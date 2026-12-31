import { Fft } from './fft';

export interface Beats {
  /** Seconds in the source. */
  times: number[];
  perMinute: number;
}

/** What the desktop asks FFmpeg for. Other rates are brought close to it. */
export const BEAT_RATE = 11_025;
const WINDOW = 512;
/** About 100 steps a second. */
const HOP = 110;
/** Edges between groups of pitches. Low ones are as narrow as they can be, so that a drum counts for more than a hiss. */
const BANDS = [1, 2, 3, 4, 5, 6, 8, 10, 13, 17, 22, 29, 38, 50, 66, 87, 115, 152, 200, 256];
const MIN_PER_MINUTE = 60;
const MAX_PER_MINUTE = 200;
/** Longer sound than this has its beats found in the first part only. */
export const MAX_BEAT_SECONDS = 1800;
/** How steadily the hits of a soundtrack must return. Speech and noise stay under it. */
const STEADY = 0.12;
/** How strongly the beats keep to one speed when the hits do not fall exactly on it. */
const TIGHTNESS = 100;

/**
 * Finds the beat of a soundtrack: where the sound suddenly grows in many pitches at once, how often that comes back,
 * and then the steady row of moments that fits best (Ellis, "Beat Tracking by Dynamic Programming", 2007).
 */
export class BeatFinder {
  private readonly fft = new Fft(WINDOW);
  private readonly shape = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW));
  private readonly divide: number;
  private readonly rate: number;
  private readonly recent = new Float64Array(WINDOW);
  private before = new Float64Array(BANDS.length - 1);
  private readonly hits: number[] = [];
  private filled = 0;
  private samples = 0;
  private sum = 0;
  private summed = 0;

  constructor(sampleRate: number) {
    this.divide = Math.max(1, Math.round(sampleRate / BEAT_RATE));
    this.rate = sampleRate / this.divide;
  }

  /** `start` is where the first frame is, in seconds. Time that nothing covers is silence. */
  add(channels: Float32Array[], start?: number): void {
    const frames = channels[0]?.length ?? 0;
    if (start !== undefined) {
      const gap = Math.round(start * this.rate) - this.samples;
      for (let i = 0; i < Math.min(gap, this.rate * MAX_BEAT_SECONDS); i++) this.push(0);
    }
    for (let i = 0; i < frames; i++) {
      for (const channel of channels) this.sum += channel[i]!;
      if (++this.summed < this.divide) continue;
      this.push(this.sum / (this.divide * channels.length));
      this.sum = 0;
      this.summed = 0;
    }
  }

  private push(value: number): void {
    if (this.samples > this.rate * MAX_BEAT_SECONDS) return;
    this.recent[this.samples % WINDOW] = value;
    this.samples++;
    if (++this.filled < HOP) return;
    this.filled = 0;
    const re = new Float64Array(WINDOW);
    const im = new Float64Array(WINDOW);
    for (let i = 0; i < WINDOW; i++) re[i] = this.recent[(this.samples + i) % WINDOW]! * this.shape[i]!;
    this.fft.forward(re, im);
    let hit = 0;
    const now = new Float64Array(BANDS.length - 1);
    for (let band = 0; band < now.length; band++) {
      let power = 0;
      for (let i = BANDS[band]!; i < BANDS[band + 1]!; i++) power += re[i]! ** 2 + im[i]! ** 2;
      now[band] = Math.log1p(100 * Math.sqrt(power));
      hit += Math.max(0, now[band]! - this.before[band]!);
    }
    this.before = now;
    this.hits.push(hit);
  }

  /** Null when the sound has no steady beat. */
  finish(): Beats | null {
    const perSecond = this.rate / HOP;
    const strength = prepared(this.hits, perSecond);
    if (!strength || strength.length < perSecond * 3) return null;
    const pace = findPace(strength, perSecond);
    if (!pace) return null;
    const path = bestPath(strength, pace);
    // A hit is noticed when it enters the window, which ends at the current step.
    const late = (WINDOW * 0.25) / this.rate;
    const times = path.map((step) => Math.max(0, ((step + 1) * HOP) / this.rate - late));
    return { times: times.map((time) => Math.round(time * 1000) / 1000), perMinute: Math.round((60 * perSecond) / pace) };
  }
}

/** Hits above what is usual around them, on one scale for loud and quiet sound. */
function prepared(hits: number[], perSecond: number): Float64Array | null {
  const reach = Math.round(perSecond * 0.4);
  const sums = new Float64Array(hits.length + 1);
  hits.forEach((hit, i) => (sums[i + 1] = sums[i]! + hit));
  const out = Float64Array.from(hits, (hit, i) => {
    const from = Math.max(0, i - reach);
    const to = Math.min(hits.length, i + reach + 1);
    return Math.max(0, hit - (sums[to]! - sums[from]!) / (to - from));
  });
  const spread = Math.sqrt(out.reduce((total, value) => total + value * value, 0) / Math.max(1, out.length));
  return spread > 1e-6 ? out.map((value) => value / spread) : null;
}

/** Steps from one beat to the next, with a fraction. */
function findPace(strength: Float64Array, perSecond: number): number | null {
  const mean = strength.reduce((total, value) => total + value, 0) / strength.length;
  // Hits a step early or late still count as the same beat.
  const soft = strength.map((value, i) => 0.25 * (strength[i - 1] ?? 0) + 0.5 * value + 0.25 * (strength[i + 1] ?? 0) - mean);
  const power = soft.reduce((total, value) => total + value * value, 0);
  const least = Math.floor((60 * perSecond) / MAX_PER_MINUTE);
  const most = Math.ceil((60 * perSecond) / MIN_PER_MINUTE);
  const match = (lag: number) => {
    let total = 0;
    for (let i = lag; i < soft.length; i++) total += soft[i]! * soft[i - lag]!;
    return total / power;
  };
  const matches = new Map<number, number>();
  for (let lag = least - 1; lag <= most * 2 + 1; lag++) matches.set(lag, match(lag));
  let best = 0;
  let bestScore = 0;
  for (let lag = least; lag <= most; lag++) {
    // People tap most music at about 120 a minute, which settles between a speed, its half and its double.
    const usual = Math.exp(-0.5 * (Math.log2((60 * perSecond) / lag / 120) / 0.9) ** 2);
    const score = (matches.get(lag)! + 0.5 * matches.get(lag * 2)!) * usual;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  if (!best || matches.get(best)! < STEADY) return null;
  const [a, b, c] = [matches.get(best - 1)!, matches.get(best)!, matches.get(best + 1)!];
  const bend = a - 2 * b + c;
  return bend < 0 ? best + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / bend)) : best;
}

function bestPath(strength: Float64Array, pace: number): number[] {
  const score = new Float64Array(strength.length);
  const from = new Int32Array(strength.length).fill(-1);
  for (let i = 0; i < strength.length; i++) {
    let best = 0;
    for (let back = Math.round(pace / 2); back <= Math.round(pace * 2); back++) {
      const j = i - back;
      if (j < 0) break;
      const value = score[j]! - TIGHTNESS * Math.log(back / pace) ** 2;
      if (value > best) {
        best = value;
        from[i] = j;
      }
    }
    score[i] = strength[i]! + best;
  }
  let at = strength.length - 1;
  for (let i = Math.max(0, strength.length - Math.round(pace)); i < strength.length; i++) if (score[i]! > score[at]!) at = i;
  const path: number[] = [];
  for (; at >= 0; at = from[at]!) path.unshift(at);
  // Beats counted on into the silence before and after the music are left out.
  const near = (step: number) => {
    let top = 0;
    for (let i = Math.max(0, step - 3); i <= Math.min(strength.length - 1, step + 3); i++) top = Math.max(top, strength[i]!);
    return top > 1;
  };
  while (path.length && !near(path[0]!)) path.shift();
  while (path.length && !near(path[path.length - 1]!)) path.pop();
  return path;
}
