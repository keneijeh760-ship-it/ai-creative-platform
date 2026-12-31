import { Denoiser } from './denoise';
import { Fft } from './fft';
import { type Biquad, SoundFilter, type Loudness, LoudnessMeter, TruePeak } from './loudness';
import { OUTPUT_RATE, Resampler, TimeStretch } from './resample';
import type { SplitPart } from './split';

/**
 * Makes a better copy of the sound of a file. Both apps run this same code, and the preview and the exports play the
 * copy, so nothing here has to be built twice. The copy has as many frames as the source, at the same times.
 */

export const VOICE_EFFECTS = [
  { id: 'deep', label: 'Deep' },
  { id: 'high', label: 'High' },
  { id: 'echo', label: 'Echo' },
  { id: 'robot', label: 'Robot' },
  { id: 'phone', label: 'Phone' },
] as const;
export type VoiceEffectId = (typeof VOICE_EFFECTS)[number]['id'];

/** Stored with a clip, so only what is turned on is in it. */
export interface SoundSettings {
  /** Only the voice, or only the music around it. Done before everything else. */
  keep?: SplitPart;
  /** Takes out steady noise. */
  noise?: true;
  /** Less rumble, more of what makes words clear, softer "s" sounds and a steadier level. */
  clear?: true;
  /** Brings the file to the usual loudness and holds back its peaks. */
  even?: true;
  voice?: VoiceEffectId;
}

/** A part of a file, in seconds of that file. */
export interface SoundPart {
  assetId: string;
  from: number;
  seconds: number;
}

/** As loud as speech should be in a video for a phone, in LUFS. */
export const TARGET_LUFS = -16;
/** The highest peak of a copy, in dBTP. Leaves room for what compressing the export adds. */
export const PEAK_DB = -1.5;
/** More would mostly bring up noise. */
const MAX_BOOST_DB = 30;

/** Only what is turned on, in a fixed order. Null when nothing is. */
export function soundSettings(settings: { keep?: SplitPart; noise?: boolean; clear?: boolean; even?: boolean; voice?: VoiceEffectId }): SoundSettings | null {
  const { keep, noise, clear, even, voice } = settings;
  const kept: SoundSettings = { ...(keep ? { keep } : {}), ...(noise ? { noise } : {}), ...(clear ? { clear } : {}), ...(even ? { even } : {}), ...(voice ? { voice } : {}) };
  return Object.keys(kept).length > 0 ? kept : null;
}

/** For values from outside. Null for anything that is not a set of settings with something turned on. */
export function parseSoundSettings(value: unknown): SoundSettings | null {
  if (typeof value !== 'object' || value === null) return null;
  const { keep, noise, clear, even, voice, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if ([noise, clear, even].some((item) => item !== undefined && typeof item !== 'boolean')) return null;
  const effect = VOICE_EFFECTS.find((item) => item.id === voice);
  if (voice !== undefined && !effect) return null;
  if (keep !== undefined && keep !== 'voice' && keep !== 'music') return null;
  return soundSettings({ ...(keep ? { keep } : {}), noise: noise === true, clear: clear === true, even: even === true, ...(effect ? { voice: effect.id } : {}) });
}

/** What was done to the sound that a clip plays. Null when it plays its own. */
export function settingsOf(audio: { cleanAssetId?: string; cleanWith?: SoundSettings } | undefined): SoundSettings | null {
  return audio?.cleanAssetId ? (audio.cleanWith ?? { noise: true }) : null;
}

/** The name of a copy, such as "talk (clean clear voice).wav". */
export function copyName(fileName: string, settings: SoundSettings): string {
  const { keep, noise, clear, even, voice } = settings;
  const parts = [noise && 'clean', clear && 'clear', even && 'even', voice].filter(Boolean);
  const what = [...parts, keep ? `${keep} only` : 'voice'].join(' ');
  return `${fileName.replace(/\.[^.]+$/, '').slice(0, 80)} (${what}).wav`;
}

/** The usual second-order filters. `gainDb` is only for the ones that raise or lower a range. */
function filter(kind: 'high-pass' | 'low-pass' | 'bell' | 'high-shelf', rate: number, hertz: number, q: number, gainDb = 0): Biquad {
  const w = (2 * Math.PI * Math.min(hertz, rate * 0.45)) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a = 10 ** (gainDb / 40);
  const by = (b0: number, b1: number, b2: number, a0: number, a1: number, a2: number): Biquad => ({ b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 });
  if (kind === 'high-pass') return by((1 + cos) / 2, -1 - cos, (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
  if (kind === 'low-pass') return by((1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha);
  if (kind === 'bell') return by(1 + alpha * a, -2 * cos, 1 - alpha * a, 1 + alpha / a, -2 * cos, 1 - alpha / a);
  const root = 2 * Math.sqrt(a) * alpha;
  return by(a * (a + 1 + (a - 1) * cos + root), -2 * a * (a - 1 + (a + 1) * cos), a * (a + 1 + (a - 1) * cos - root), a + 1 - (a - 1) * cos + root, 2 * (a - 1 - (a + 1) * cos), a + 1 - (a - 1) * cos - root);
}

/** Two of these in a row fall off by 24 dB for every octave. */
const STEEP = [0.5412, 1.3066];
const chain = (steps: Biquad[]) => {
  const filters = steps.map((step) => new SoundFilter(step));
  return (value: number) => {
    let now = value;
    for (const item of filters) now = item.next(now);
    return now;
  };
};
/** How far a smoothed value goes towards the new one with each sample. */
const pace = (seconds: number, rate: number) => 1 - Math.exp(-1 / (seconds * rate));

/** What "Make the voice clearer" does to the balance of low and high. */
const TONE = {
  rumble: 80,
  /** Boxy sound of a small room. */
  mud: { hertz: 280, q: 0.9, gainDb: -2.5 },
  /** Consonants are here. */
  speech: { hertz: 3200, q: 0.7, gainDb: 4.5 },
  /** An "s" starts here. Above `share` of the whole it is turned down, by at most `mostDb`. */
  hiss: { hertz: 5500, share: 0.32, mostDb: -9 },
};

class Tone {
  private readonly shape: ((value: number) => number)[];
  private readonly hiss: ((value: number) => number)[];
  private readonly fast: number;
  private readonly slow: number;
  private whole = 0;
  private sharp = 0;
  private gain = 1;

  constructor(
    rate: number,
    private readonly channels: number,
  ) {
    const { rumble, mud, speech, hiss } = TONE;
    const steps = [
      ...STEEP.map((q) => filter('high-pass', rate, rumble, q)),
      filter('bell', rate, mud.hertz, mud.q, mud.gainDb),
      filter('bell', rate, speech.hertz, speech.q, speech.gainDb),
    ];
    this.shape = Array.from({ length: channels }, () => chain(steps));
    this.hiss = Array.from({ length: channels }, () => chain([filter('high-pass', rate, hiss.hertz, 0.7071)]));
    this.fast = pace(0.004, rate);
    this.slow = pace(0.04, rate);
  }

  process(sound: Float32Array[]): Float32Array[] {
    const out = sound.map((channel) => new Float32Array(channel.length));
    const most = 10 ** (TONE.hiss.mostDb / 20);
    const high = new Float64Array(this.channels);
    for (let i = 0; i < out[0]!.length; i++) {
      let whole = 0;
      let sharp = 0;
      for (let c = 0; c < this.channels; c++) {
        const value = this.shape[c]!(sound[c]![i]!);
        high[c] = this.hiss[c]!(value);
        out[c]![i] = value;
        whole += value * value;
        sharp += high[c]! ** 2;
      }
      this.whole += (whole - this.whole) * this.fast;
      this.sharp += (sharp - this.sharp) * this.fast;
      const share = Math.sqrt(this.sharp / (this.whole + 1e-12));
      const wanted = Math.max(most, Math.min(1, TONE.hiss.share / share));
      this.gain += (wanted - this.gain) * (wanted < this.gain ? this.fast : this.slow);
      for (let c = 0; c < this.channels; c++) out[c]![i]! -= (1 - this.gain) * high[c]!;
    }
    return out;
  }
}

/** The part that needs nothing but the sound before it. What it gives back is kept, and `finishVoice` goes on from there. */
export class VoiceStart {
  private readonly denoiser: Denoiser | null;
  private readonly tone: Tone | null;
  private readonly source: LoudnessMeter;
  private readonly treated: LoudnessMeter;

  constructor(rate: number, channels: number, settings: SoundSettings) {
    this.denoiser = settings.noise ? new Denoiser(rate, channels) : null;
    this.tone = settings.clear ? new Tone(rate, channels) : null;
    this.source = new LoudnessMeter(rate, channels);
    this.treated = new LoudnessMeter(rate, channels);
  }

  process(sound: Float32Array[]): Float32Array[] {
    this.source.add(sound);
    return this.rest(this.denoiser ? this.denoiser.process(sound) : sound);
  }

  flush(): Float32Array[] {
    return this.denoiser ? this.rest(this.denoiser.flush()) : [];
  }

  loudness(): { source: Loudness; treated: Loudness; levels: number[] } {
    return { source: this.source.finish(), treated: this.treated.finish(), levels: this.treated.levels() };
  }

  private rest(sound: Float32Array[]): Float32Array[] {
    const out = this.tone ? this.tone.process(sound) : sound;
    this.treated.add(out);
    return out;
  }
}

/** Gives the next frames in order, and silence once there are no more. */
export type Pull = (count: number) => Promise<Float32Array[]>;

const join = (a: Float32Array, b: Float32Array) => {
  const both = new Float32Array(a.length + b.length);
  both.set(a);
  both.set(b, a.length);
  return both;
};

const TENTH = 0.1;
/** How far around a moment its level is taken from, in tenths of a second: longer than a word, shorter than a thought. */
const AROUND = 15;

/** Decibels for every tenth of a second that bring a voice that comes nearer, or goes away, back to one level. */
export function steadyGains(levels: number[], lufs: number): number[] {
  const wanted = levels.map((_, i): number | null => {
    const near = levels.slice(Math.max(0, i - AROUND), i + AROUND + 1);
    const top = near.reduce((most, level) => Math.max(most, level), -Infinity);
    // Nobody speaks here. Raising it would only raise the noise.
    if (top < lufs - 24) return null;
    const spoken = near.filter((level) => level > top - 12);
    const level = 10 * Math.log10(spoken.reduce((sum, item) => sum + 10 ** (item / 10), 0) / spoken.length);
    return Math.max(-6, Math.min(11, 0.75 * (lufs - level)));
  });
  let last = wanted.find((gain) => gain !== null) ?? 0;
  const held = wanted.map((gain) => (last = gain ?? last));
  const REST = 5;
  return held.map((_, i) => {
    const near = held.slice(Math.max(0, i - REST), i + REST + 1);
    return near.reduce((sum, gain) => sum + gain, 0) / near.length;
  });
}

function steadied(pull: Pull, rate: number, gains: number[]): Pull {
  let at = 0;
  return async (count) => {
    const sound = await pull(count);
    for (let i = 0; i < count; i++, at++) {
      const place = Math.max(0, at / rate / TENTH - 0.5);
      const before = Math.floor(place);
      const a = gains[Math.min(before, gains.length - 1)] ?? 0;
      const b = gains[Math.min(before + 1, gains.length - 1)] ?? 0;
      const gain = 10 ** ((a + (b - a) * (place - before)) / 20);
      for (const channel of sound) channel[i]! *= gain;
    }
    return sound;
  };
}

/** Brings loud and quiet words closer together. Levels are measured from the loudness of the whole. */
function compressed(pull: Pull, rate: number, lufs: number): Pull {
  const RATIO = 2.5;
  const KNEE = 8;
  const threshold = lufs - 4;
  const level = pace(0.012, rate);
  const [attack, release] = [pace(0.006, rate), pace(0.16, rate)];
  let power = 0;
  let turned = 0;
  return async (count) => {
    const sound = await pull(count);
    const out = sound.map((channel) => new Float32Array(count));
    for (let i = 0; i < count; i++) {
      let sum = 0;
      for (const channel of sound) sum += channel[i]! ** 2;
      power += ((sum * 2) / sound.length - power) * level;
      const over = 10 * Math.log10(power + 1e-12) - threshold;
      const wanted = (1 / RATIO - 1) * (over <= -KNEE / 2 ? 0 : over >= KNEE / 2 ? over : (over + KNEE / 2) ** 2 / (2 * KNEE));
      turned += (wanted - turned) * (wanted < turned ? attack : release);
      const gain = 10 ** (turned / 20);
      for (let c = 0; c < sound.length; c++) out[c]![i] = sound[c]![i]! * gain;
    }
    return out;
  };
}

/** Another pitch at the same length: stretched without changing the pitch, then played faster or slower. */
function pitched(pull: Pull, channels: number, by: number): Pull {
  const stretch = new TimeStretch(1 / by, async (from, count) => {
    // It starts reading a little before the sound does.
    const early = Math.min(count, Math.max(0, -from));
    const sound = await pull(count - early);
    const padded = sound.map((channel) => join(new Float32Array(early), channel));
    return [padded[0]!, padded[1] ?? padded[0]!];
  });
  const resampler = new Resampler(by * OUTPUT_RATE);
  let held = [0, 1].map(() => new Float32Array(resampler.margin));
  let base = -resampler.margin;
  let done = 0;
  return async (count) => {
    const position = done * by;
    const until = Math.ceil((done + count) * by) + resampler.margin + 1;
    const more = await stretch.next(until - base - held[0]!.length);
    held = held.map((channel, side) => join(channel, more[side]!));
    const out = Array.from({ length: channels }, (_, side) => {
      const channel = new Float32Array(count);
      resampler.mix(held[side]!, base, position, channel, 0, count, () => 1);
      return channel;
    });
    done += count;
    const spent = Math.max(0, Math.floor(done * by) - resampler.margin - base);
    held = held.map((channel) => channel.slice(spent));
    base += spent;
    return out;
  };
}

/** The same pitch all the time: the waves in every short piece are lined up again, a hundred times a second. */
function robotic(pull: Pull, channels: number, rate: number): Pull {
  const size = 2 ** Math.round(Math.log2(rate * 0.0232));
  const hop = Math.round(rate / 105);
  const fft = new Fft(size);
  const shape = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / size));
  let input = Array.from({ length: channels }, () => new Float32Array(size / 2));
  const tail = Array.from({ length: channels }, () => new Float64Array(size + hop));
  let ready = Array.from({ length: channels }, () => new Float32Array(0));
  let skip = size / 2;
  const step = async () => {
    const more = await pull(size - input[0]!.length);
    input = input.map((channel, c) => join(channel, more[c]!));
    const made = input.map((channel, c) => {
      const re = Float64Array.from(channel, (value, i) => value * shape[i]!);
      const im = new Float64Array(size);
      fft.forward(re, im);
      for (let bin = 0; bin < size; bin++) {
        re[bin] = Math.hypot(re[bin]!, im[bin]!);
        im[bin] = 0;
      }
      fft.inverse(re, im);
      const sum = tail[c]!;
      for (let i = 0; i < size; i++) sum[i]! += re[(i + size / 2) % size]! * shape[i]!;
      const out = Float32Array.from(sum.subarray(0, hop));
      sum.copyWithin(0, hop);
      sum.fill(0, size);
      return out;
    });
    input = input.map((channel) => channel.slice(hop));
    const drop = Math.min(skip, hop);
    skip -= drop;
    ready = ready.map((channel, c) => join(channel, made[c]!.subarray(drop)));
  };
  return async (count) => {
    while (ready[0]!.length < count) await step();
    const out = ready.map((channel) => channel.slice(0, count));
    ready = ready.map((channel) => channel.slice(count));
    return out;
  };
}

/** Repeats that get quieter and duller. */
function echoing(pull: Pull, channels: number, rate: number): Pull {
  const length = Math.round(rate * 0.24);
  const lines = Array.from({ length: channels }, () => ({ held: new Float32Array(length), dull: new SoundFilter(filter('low-pass', rate, 3500, 0.7071)) }));
  let at = 0;
  return async (count) => {
    const sound = await pull(count);
    const out = sound.map((channel) => new Float32Array(channel));
    for (let i = 0; i < count; i++) {
      for (const [c, { held, dull }] of lines.entries()) {
        const back = held[at]!;
        out[c]![i]! += 0.55 * back;
        held[at] = dull.next(sound[c]![i]! + 0.45 * back);
      }
      at = (at + 1) % length;
    }
    return out;
  };
}

/** Only the narrow range that an old telephone carries, a little distorted. */
function phoned(pull: Pull, channels: number, rate: number, lufs: number): Pull {
  const steps = [...STEEP.map((q) => filter('high-pass', rate, 380, q)), ...STEEP.map((q) => filter('low-pass', rate, 3100, q))];
  const before = Array.from({ length: channels }, () => chain(steps));
  const after = Array.from({ length: channels }, () => chain(steps.slice(2)));
  const drive = 10 ** ((-8 - lufs) / 20);
  return async (count) => (await pull(count)).map((channel, c) => channel.map((value) => after[c]!(Math.tanh(before[c]!(value) * drive))));
}

/** Louder or quieter, with every peak kept under the limit. Turning down starts early, so it is not heard as a click. */
function levelled(pull: Pull, rate: number, gainDb: number): Pull {
  const by = 10 ** (gainDb / 20);
  const limit = 10 ** (PEAK_DB / 20);
  const ahead = Math.round(rate * 0.005);
  const release = pace(0.06, rate);
  let held: Float32Array[] | null = null;
  let peaks: TruePeak[] = [];
  /** The gain that each held sample needs on its own. */
  let needs = new Float32Array(0);
  let gain = 1;
  const more = async (count: number) => {
    const sound = (await pull(count)).map((channel) => channel.map((value) => value * by));
    if (!held) peaks = sound.map(() => new TruePeak());
    const own = new Float32Array(count).fill(1);
    for (const [c, channel] of sound.entries()) {
      const levels = peaks[c]!.next(channel, limit);
      for (let i = 0; i < count; i++) if (levels[i]! > limit) own[i] = Math.min(own[i]!, limit / levels[i]!);
    }
    held = held ? held.map((channel, c) => join(channel, sound[c]!)) : sound;
    needs = join(needs, own);
  };
  return async (count) => {
    await more(count + (held ? 0 : ahead + TruePeak.delay));
    // A peak is known a few samples late, and can lie between two samples, which then both get its gain.
    const wanted = new Float32Array(needs.length);
    for (let i = 0; i < wanted.length; i++) wanted[i] = Math.min(needs[i + TruePeak.delay - 1] ?? 1, needs[i + TruePeak.delay] ?? 1);
    for (let i = wanted.length - 2; i >= 0; i--) wanted[i] = Math.min(wanted[i]!, wanted[i + 1]! + 1 / ahead);
    const gains = new Float32Array(count);
    for (let i = 0; i < count; i++) gains[i] = gain = Math.min(wanted[i]!, gain + (1 - gain) * release);
    const out = held!.map((channel) => Float32Array.from(gains, (value, i) => channel[i]! * value));
    held = held!.map((channel) => channel.slice(count));
    needs = needs.slice(count);
    return out;
  };
}

/** True when the first part alone does not finish the copy. */
export const needsFinish = ({ clear, even, voice }: SoundSettings): boolean => Boolean(clear || even || voice);

/** Goes through what `VoiceStart` gave, as often as `open` starts it again, and hands over the finished copy in order. */
export async function finishVoice({
  settings: { clear, even, voice },
  rate,
  channels,
  frames,
  loudness: { source, treated, levels },
  open,
  write,
  signal,
}: {
  settings: SoundSettings;
  rate: number;
  channels: number;
  frames: number;
  loudness: ReturnType<VoiceStart['loudness']>;
  open: () => Pull;
  write: (sound: Float32Array[]) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const lufs = treated.lufs ?? TARGET_LUFS;
  const gains = clear ? steadyGains(levels, lufs) : [];
  const made = (): Pull => {
    let pull = open();
    if (clear) pull = compressed(steadied(pull, rate, gains), rate, lufs);
    if (voice === 'deep') pull = pitched(pull, channels, 2 ** (-4 / 12));
    if (voice === 'high') pull = pitched(pull, channels, 2 ** (5 / 12));
    if (voice === 'robot') pull = robotic(pull, channels, rate);
    if (voice === 'echo') pull = echoing(pull, channels, rate);
    if (voice === 'phone') pull = phoned(pull, channels, rate, lufs);
    return pull;
  };
  const run = async (pull: Pull, take: (sound: Float32Array[]) => void) => {
    for (let at = 0; at < frames; at += rate) {
      signal?.throwIfAborted();
      take(await pull(Math.min(rate, frames - at)));
    }
  };
  const measured = async (pull: Pull) => {
    const meter = new LoudnessMeter(rate, channels);
    await run(pull, (sound) => meter.add(sound));
    return meter.finish();
  };
  const target = clear || even ? TARGET_LUFS : source.lufs;
  let gainDb = 0;
  if (target !== null && treated.lufs !== null) {
    const now = await measured(made());
    gainDb = now.lufs === null ? 0 : Math.min(MAX_BOOST_DB, target - now.lufs);
    // Holding back peaks takes some loudness with it, which is given back.
    for (let round = 0; round < 2 && now.peakDb + gainDb > PEAK_DB; round++) {
      const { lufs: limited } = await measured(levelled(made(), rate, gainDb));
      if (limited === null || Math.abs(target - limited) < 0.3) break;
      gainDb = Math.min(MAX_BOOST_DB, gainDb + Math.max(-4, Math.min(4, target - limited)));
    }
  }
  await run(levelled(made(), rate, gainDb), write);
}
