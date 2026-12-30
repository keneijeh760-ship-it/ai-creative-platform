import { describe, expect, it } from 'vitest';
import { Denoiser } from './denoise';

const RATE = 48_000;
function random(seed: number): () => number {
  return () => ((seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0) / 2 ** 32) - 0.5;
}
/** Syllables with overtones that move in pitch, and a pause of 0.5 s every two seconds. */
const voice = Float32Array.from({ length: RATE * 8 }, (_, i) => {
  const t = i / RATE;
  if (t % 2 > 1.5) return 0;
  const phase = 2 * Math.PI * (140 * t + 3 * Math.sin(2 * Math.PI * 1.3 * t));
  let sum = 0;
  for (let k = 1; k < 18; k++) sum += Math.sin(k * phase) / k;
  return 0.18 * sum * Math.abs(Math.sin(Math.PI * 3.1 * t));
});
function clean(sound: Float32Array[], size = 7001, rate = RATE): Float32Array[] {
  const denoiser = new Denoiser(rate, sound.length);
  const parts: Float32Array[][] = [];
  for (let at = 0; at < sound[0]!.length; at += size) parts.push(denoiser.process(sound.map((channel) => channel.subarray(at, at + size))));
  parts.push(denoiser.flush());
  return sound.map((_, c) => Float32Array.from(parts.flatMap((part) => [...part[c]!])));
}
const power = (sound: ArrayLike<number>, from: number, to: number) => {
  let sum = 0;
  for (let i = Math.round(from * RATE); i < to * RATE; i++) sum += sound[i]! ** 2;
  return sum / ((to - from) * RATE);
};
const db = (ratio: number) => 10 * Math.log10(ratio);

describe('noise removal', () => {
  it('takes a fan and a hum out of the pauses and leaves the voice in place', () => {
    const noise = random(5);
    let low = 0;
    const noisy = voice.map((value, i) => {
      low = 0.9 * low + noise() * 0.02;
      return value + low + noise() * 0.02 + 0.01 * Math.sin((2 * Math.PI * 50 * i) / RATE);
    });
    const [out] = clean([noisy]) as [Float32Array];
    expect(out.length).toBe(noisy.length);
    for (const pause of [1.6, 3.6, 5.6]) expect(db(power(noisy, pause, pause + 0.35) / power(out, pause, pause + 0.35))).toBeGreaterThan(14);
    const error = (sound: Float32Array) => power(sound.map((value, i) => value - voice[i]!), 0, 7.9);
    // Closer to the real voice than before, which also means that nothing moved in time.
    expect(db(error(noisy) / error(out))).toBeGreaterThan(3);
    expect(Math.abs(db(power(out, 0.1, 1.4) / power(voice, 0.1, 1.4)))).toBeLessThan(1);
  });

  it('leaves a clean voice, silence and very short sound as they are', () => {
    const [out] = clean([voice]) as [Float32Array];
    expect(db(power(voice, 0, 7.9) / power(out.map((value, i) => value - voice[i]!), 0, 7.9))).toBeGreaterThan(20);
    expect(Math.max(...clean([new Float32Array(5000)])[0]!)).toBe(0);
    for (const length of [1, 300, 512, 513, 1500]) expect(clean([voice.subarray(0, length)])[0]!.length).toBe(length);
  });

  it('gives the same result however the sound is cut up, and keeps left and right apart', () => {
    const noise = random(9);
    const left = voice.subarray(0, RATE * 3).map((value) => value + noise() * 0.02);
    const right = left.map((value) => value * 0.25);
    const a = clean([left, right], 1000);
    const b = clean([left, right], 65_536);
    expect(a[0]!.every((value, i) => value === b[0]![i])).toBe(true);
    expect(a[0]!.every((value, i) => Math.abs(value * 0.25 - a[1]![i]!) < 1e-6)).toBe(true);
  });
});
