import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type NetworkRunner, openNetworks, SPLIT_BINS, SPLIT_FRAMES, SPLIT_RATE, Splitter, ToSplitRate } from './split';
import { copyName, parseSoundSettings } from './voice';

const wave = (frames: number, make: (t: number) => number) => Float32Array.from({ length: frames }, (_, i) => make(i / SPLIT_RATE));
async function through(splitter: Splitter, sound: Float32Array[], step: number): Promise<Float32Array[]> {
  const parts: Float32Array[][] = [];
  for (let at = 0; at < sound[0]!.length; at += step) parts.push(await splitter.process(sound.map((channel) => channel.subarray(at, at + step))));
  parts.push(await splitter.flush());
  return sound.map((_, c) => Float32Array.from(parts.flatMap((part) => [...part[c]!])));
}
const peak = (sound: Float32Array) => sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
/** How far apart two sounds are, in dB below the first. */
const apart = (a: Float32Array, b: Float32Array) => 10 * Math.log10(a.reduce((sum, value, i) => sum + (value - b[i]!) ** 2, 1e-20) / a.reduce((sum, value) => sum + value ** 2, 1e-20));

describe('separating voice and music', { timeout: 120_000 }, () => {
  const left = wave(700_001, (t) => 0.3 * Math.sin(2 * Math.PI * 440 * t) * Math.sin(3 * t));
  const right = wave(700_001, (t) => 0.2 * Math.sin(2 * Math.PI * 3000 * t + Math.sin(5 * t)));

  it('gives back every sample at its moment when a network finds that everything belongs to one part', async () => {
    const all = async (levels: Float32Array) => ({ voice: levels, music: new Float32Array(levels.length) });
    const [a, b] = await through(new Splitter(2, 'voice', all), [left, right], 44_100);
    expect(a).toHaveLength(left.length);
    expect(apart(left, a!)).toBeLessThan(-90);
    expect(apart(right, b!)).toBeLessThan(-90);
    const [mono] = await through(new Splitter(1, 'voice', all), [left], 7001);
    expect(apart(left, mono!)).toBeLessThan(-90);
    const [nothing] = await through(new Splitter(1, 'music', all), [left], 44_100);
    expect(peak(nothing!.subarray(5000, 300_000))).toBeLessThan(0.001);
  });

  it('keeps the two channels apart', async () => {
    const onlyLeft = async (levels: Float32Array) => {
      const voice = levels.map((level, i) => (i < SPLIT_FRAMES * SPLIT_BINS ? level : 0));
      return { voice, music: levels.map((level, i) => level - voice[i]!) };
    };
    const [a, b] = await through(new Splitter(2, 'voice', onlyLeft), [left, right], 44_100);
    expect(apart(left, a!)).toBeLessThan(-90);
    expect(peak(b!)).toBeLessThan(0.003);
  });

  it('changes the rate without moving anything', () => {
    const at48 = Float32Array.from({ length: 480_000 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 48_000));
    const rate = new ToSplitRate(48_000, 1);
    const parts = [];
    for (let at = 0; at < at48.length; at += 1024) parts.push(rate.process([at48.subarray(at, at + 1024)])[0]!);
    parts.push(rate.flush()[0]!);
    const out = Float32Array.from(parts.flatMap((part) => [...part]));
    expect(out).toHaveLength(441_000);
    expect(apart(wave(440_000, (t) => Math.sin(2 * Math.PI * 440 * t)).subarray(100), out.subarray(100, 440_000))).toBeLessThan(-60);
  });

  it('runs the real networks: a steady chord is music', async () => {
    const file = (name: string) => readFileSync(new URL(`../models/split/${name}`, import.meta.url));
    const runner = (await import('../models/split/ort.wasm.bundle.min.mjs')) as NetworkRunner;
    const networks = await openNetworks(runner, { program: file('ort-wasm-simd-threaded.wasm'), voice: file('voice.onnx'), music: file('music.onnx') });
    const chord = wave(8 * SPLIT_RATE, (t) => [220, 277.2, 329.6, 440].reduce((sum, hz) => sum + 0.08 * Math.sin(2 * Math.PI * hz * t) * Math.exp(-3 * (t % 0.5)), 0));
    const [music] = await through(new Splitter(1, 'music', networks), [chord], 44_100);
    expect(apart(chord, music!)).toBeLessThan(-10);
  });

  it('names the copy after what stays, and takes only what it knows', () => {
    expect(copyName('song.mp3', { keep: 'music' })).toBe('song (music only).wav');
    expect(copyName('talk.mp4', { keep: 'voice', noise: true, clear: true })).toBe('talk (clean clear voice only).wav');
    expect(copyName('talk.mp4', { clear: true })).toBe('talk (clear voice).wav');
    expect(parseSoundSettings({ keep: 'voice' })).toEqual({ keep: 'voice' });
    expect(parseSoundSettings({ keep: 'drums' })).toBeNull();
  });
});
