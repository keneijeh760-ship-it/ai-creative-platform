import { describe, expect, it } from 'vitest';
import { MATCH_RATE, matchSounds as match, SoundPrint } from './sound-match';

/** With real pauses, so the test runner can get a word in. */
const matchSounds = (a: Int16Array, b: Int16Array, near: number) => match(a, b, near, () => new Promise((resolve) => setImmediate(resolve)));

const random = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;

/** Syllables of a made-up speaker: voiced sound with changing pitch and formants, hisses and pauses. */
function talk(seconds: number, seed: number): Float32Array {
  const next = random(seed);
  const out = new Float32Array(seconds * MATCH_RATE);
  let at = 0;
  while (at < out.length) {
    const length = Math.round((0.12 + 0.1 * Math.abs(next())) * MATCH_RATE);
    const pitch = 120 + 50 * next();
    const formants = [500 + 250 * next(), 1500 + 600 * next(), 2600 + 400 * next()];
    const hiss = next() > 0.5;
    for (let i = 0; i < length && at + i < out.length; i++) {
      const envelope = Math.sin((Math.PI * i) / length) ** 0.5;
      let value = 0;
      if (hiss) value = next() * 0.25;
      else for (let h = 1; h * pitch < 3500; h++) value += Math.sin((2 * Math.PI * h * pitch * i) / MATCH_RATE) * Math.max(...formants.map((f) => Math.exp(-(((h * pitch - f) / 150) ** 2)))) * 0.2;
      out[at + i] = value * envelope;
    }
    at += length + Math.round(Math.max(0, next()) ** 3 * 1.5 * MATCH_RATE) + 200;
  }
  return out;
}

/** What another device hears: from `from` on, in a room, with noise, uneven tone and a clock that is a little off. */
function heard(sound: Float32Array, from: number, seconds: number, { noise, drift, seed }: { noise: number; drift: number; seed: number }): Int16Array {
  const next = random(seed);
  const echoes = Array.from({ length: 40 }, (_, i) => ({ delay: Math.round((0.004 + i * 0.006 + 0.002 * next()) * MATCH_RATE), gain: 0.5 * next() * Math.exp(-i / 12) }));
  const at = (place: number) => {
    const low = Math.floor(place);
    const part = place - low;
    return (sound[low] ?? 0) * (1 - part) + (sound[low + 1] ?? 0) * part;
  };
  let before = 0;
  const out = Float32Array.from({ length: seconds * MATCH_RATE }, (_, i) => {
    const place = from * MATCH_RATE + i * (1 + drift);
    const value = at(place) + echoes.reduce((sum, echo) => sum + echo.gain * at(place - echo.delay), 0);
    const bright = value - 0.6 * before;
    before = value;
    return bright + noise * next();
  });
  const print = new SoundPrint();
  print.add(out);
  return print.samples();
}

describe('lining up two recordings by their sound', { timeout: 120_000 }, () => {
  const scene = talk(90, 7);
  const clean = (from: number, seconds: number) => heard(scene, from, seconds, { noise: 0.002, drift: 0, seed: 3 });

  it('finds the place to within a few milliseconds, with another tone, echo, noise and a drifting clock', async () => {
    // The microphone started 6.4 s after the video, then 4.25 s before it, then only shares its end.
    for (const [mic, video] of [[16.4, 10], [5.75, 10], [40, 10]] as const) {
      const found = await matchSounds(clean(mic, 40), heard(scene, video, 45, { noise: 0.06, drift: 4e-5, seed: 9 }), 20);
      expect(found, `${mic}`).not.toBeNull();
      expect(found!.agreement).toBeGreaterThan(0.8);
      expect(Math.abs(found!.offset - (mic - video))).toBeLessThan(0.008);
    }
    const short = await matchSounds(clean(31, 5), heard(scene, 10, 45, { noise: 0.03, drift: 0, seed: 9 }), 2);
    expect(Math.abs(short!.offset - 21)).toBeLessThan(0.008);
  });

  it('takes the sound itself and not its echo when loudness rises slowly under noise', async () => {
    const next = random(4);
    const swell = (t: number) => (Math.sin(3.1 * t + 4) * Math.sin(0.13 * t * t + t)) ** 2;
    const waves = Float32Array.from({ length: 30 * MATCH_RATE }, (_, i) => 0.1 * swell(i / MATCH_RATE) * next());
    const hiss = random(8);
    const camera = Float32Array.from({ length: 20 * MATCH_RATE }, (_, i) => {
      const at = (delay: number) => waves[i + 2 * MATCH_RATE - delay]!;
      return 0.24 * at(0) + 0.15 * at(184) + 0.09 * at(328) + 0.01 * hiss();
    });
    const print = (sound: Float32Array) => {
      const all = new SoundPrint();
      all.add(sound);
      return all.samples();
    };
    const recorder = print(waves.slice(5.32 * MATCH_RATE, 17 * MATCH_RATE));
    for (const near of [0, 9]) expect((await matchSounds(print(camera), recorder, near))?.offset).toBeCloseTo(-3.32, 3);
  });

  it('says so when they did not hear the same', async () => {
    for (let i = 0; i < 4; i++) expect(await matchSounds(heard(talk(40, 100 + i), 0, 40, { noise: 0.01, drift: 0, seed: i }), clean(0, i % 2 ? 8 : 45), 10), `${i}`).toBeNull();
    expect(await matchSounds(new Int16Array(200_000), clean(0, 20), 1)).toBeNull();
    expect(await matchSounds(new Int16Array(500), clean(0, 20), 0)).toBeNull();
  });
});
