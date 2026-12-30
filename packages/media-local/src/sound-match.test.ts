import { describe, expect, it } from 'vitest';
import { MATCH_RATE, matchSounds, SoundPrint } from './sound-match';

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
      const match = await matchSounds(clean(mic, 40), heard(scene, video, 45, { noise: 0.06, drift: 4e-5, seed: 9 }), 20);
      expect(match, `${mic}`).not.toBeNull();
      expect(match!.agreement).toBeGreaterThan(0.8);
      expect(Math.abs(match!.offset - (mic - video))).toBeLessThan(0.008);
    }
    const short = await matchSounds(clean(31, 5), heard(scene, 10, 45, { noise: 0.03, drift: 0, seed: 9 }), 2);
    expect(Math.abs(short!.offset - 21)).toBeLessThan(0.008);
  });

  it('says so when they did not hear the same', async () => {
    for (let i = 0; i < 4; i++) expect(await matchSounds(heard(talk(40, 100 + i), 0, 40, { noise: 0.01, drift: 0, seed: i }), clean(0, i % 2 ? 8 : 45), 10), `${i}`).toBeNull();
    expect(await matchSounds(new Int16Array(200_000), clean(0, 20), 1)).toBeNull();
    expect(await matchSounds(new Int16Array(500), clean(0, 20), 0)).toBeNull();
  });
});
