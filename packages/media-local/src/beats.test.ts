import { describe, expect, it } from 'vitest';
import { BeatFinder } from './beats';
import { Fft } from './fft';

/** The same numbers on every run. */
function random(seed: number): () => number {
  return () => ((seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0) / 2 ** 32);
}

/** Drums: a low thump on each beat, a hiss halfway, a steady chord below, and some noise. */
function music(rate: number, seconds: number, perMinute: number, first: number): Float32Array {
  const noise = random(7);
  const beat = 60 / perMinute;
  return Float32Array.from({ length: rate * seconds }, (_, i) => {
    const t = i / rate;
    let value = 0.05 * Math.sin(2 * Math.PI * 220 * t) + 0.05 * Math.sin(2 * Math.PI * 277 * t) + 0.01 * (noise() - 0.5);
    if (t < first) return value;
    const since = (t - first) % beat;
    value += 0.6 * Math.exp(-since * 18) * Math.sin(2 * Math.PI * (55 + 60 * Math.exp(-since * 30)) * since);
    const half = (t - first + beat / 2) % beat;
    return value + 0.12 * Math.exp(-half * 60) * (noise() - 0.5);
  });
}

function find(sound: Float32Array, rate: number) {
  const finder = new BeatFinder(rate);
  // In uneven pieces, the way files are read.
  for (let at = 0; at < sound.length; at += 5000) finder.add([sound.subarray(at, at + 5000)], at / rate);
  return finder.finish();
}

describe('beats', () => {
  it('undoes its own Fourier transform', () => {
    const fft = new Fft(16);
    const re = Float64Array.from({ length: 16 }, (_, i) => Math.sin(i * i));
    const im = new Float64Array(16);
    const before = [...re];
    fft.forward(re, im);
    fft.inverse(re, im);
    re.forEach((value, i) => expect(value).toBeCloseTo(before[i]!, 9));
  });

  it.each([
    [44_100, 120, 0.5],
    [48_000, 93, 0.8],
    [11_025, 140, 0.2],
    [44_100, 174, 1.1],
  ])('finds every beat of music at %i Hz and %i a minute', (rate, perMinute, first) => {
    const found = find(music(rate, 20, perMinute, first), rate)!;
    const beat = 60 / perMinute;
    // Half or double the speed still falls on the beat, and is how people tap very fast or slow music.
    expect([perMinute, perMinute / 2, perMinute * 2].some((speed) => Math.abs(found.perMinute - speed) <= 2)).toBe(true);
    expect(found.times.length).toBeGreaterThan(20 / beat / 2 - 2);
    const errors = found.times.map((time) => {
      const off = (((time - first) % beat) + beat) % beat;
      return Math.min(off, beat - off);
    });
    expect(Math.max(...errors.slice(1, -1))).toBeLessThan(0.05);
    expect(errors.reduce((sum, value) => sum + value, 0) / errors.length).toBeLessThan(0.015);
  });

  it('says so when there is no beat', () => {
    const noise = random(3);
    expect(find(Float32Array.from({ length: 11_025 * 20 }, () => noise() - 0.5), 11_025)).toBeNull();
    expect(find(new Float32Array(11_025 * 20), 11_025)).toBeNull();
    // Words: bursts of uneven length with uneven pauses.
    const talk = new Float32Array(11_025 * 30);
    for (let at = 0; at < talk.length; ) {
      const length = 11_025 * (0.08 + noise() * 0.5);
      for (let i = 0; i < length && at + i < talk.length; i++) talk[at + i] = 0.4 * Math.sin((Math.PI * i) / length) * (noise() - 0.5 + Math.sin(i * 0.09));
      at += Math.round(length + 11_025 * noise() * 0.6);
    }
    expect(find(talk, 11_025)).toBeNull();
  });
});
