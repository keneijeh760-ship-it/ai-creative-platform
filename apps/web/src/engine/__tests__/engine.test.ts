import type { CompositionView } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import type { LocalMediaAsset } from '../../../../../packages/ui/src/platform';
import { Limiter, OUTPUT_RATE, Resampler, toStereo } from '../audio-dsp';
import { planRender } from '../render-plan';
import { AudioAnalyser, keepRanges } from '../silence';

const sine = (frequency: number, rate: number, frames: number, level = 0.5) =>
  Float32Array.from({ length: frames }, (_, i) => level * Math.sin((2 * Math.PI * frequency * i) / rate));

describe('resampler', () => {
  it('passes 48 kHz sound through untouched', () => {
    const input = sine(440, OUTPUT_RATE, 2000);
    const out = new Float32Array(1000);
    new Resampler(OUTPUT_RATE).mix(input, 0, 500, out, 0, 1000, () => 1);
    expect(out).toEqual(input.slice(500, 1500));
  });

  it('turns 44.1 kHz into the same tone at 48 kHz, with no seam between blocks', () => {
    const input = sine(1000, 44_100, 44_100);
    const wanted = sine(1000, OUTPUT_RATE, OUTPUT_RATE);
    const resampler = new Resampler(44_100);
    const out = new Float32Array(20_000);
    for (const [from, count] of [[0, 7001], [7001, 12_999]] as const)
      resampler.mix(input, 0, ((4800 + from) * 44_100) / OUTPUT_RATE, out, from, count, () => 1);
    let worst = 0;
    for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i]! - wanted[4800 + i]!));
    expect(worst).toBeLessThan(0.001);
  });
});

describe('limiter', () => {
  it('keeps loud peaks under the ceiling and leaves quiet sound alone', () => {
    const limiter = new Limiter();
    const loud = sine(200, OUTPUT_RATE, 9600, 1.8);
    const [body] = limiter.process(loud, loud);
    const [tail] = limiter.flush();
    for (const value of [...body, ...tail]) expect(Math.abs(value)).toBeLessThanOrEqual(0.9701);

    const quiet = sine(200, OUTPUT_RATE, 9600, 0.4);
    const [same] = new Limiter().process(quiet, quiet);
    expect(same.slice(Limiter.delay)).toEqual(quiet.slice(0, quiet.length - Limiter.delay));
  });
});

it('plays mono on both sides at full level', () => {
  const mono = sine(100, 8000, 10);
  expect(toStereo([mono])).toEqual([mono, mono]);
});

describe('silence', () => {
  it('finds a pause, whatever the block size', () => {
    const rate = 8000;
    const sound = new Float32Array(rate * 3);
    sound.set(sine(300, rate, rate), 0);
    sound.set(sine(300, rate, rate), rate * 2);
    for (const block of [100, 1024, sound.length]) {
      const analyser = new AudioAnalyser(rate);
      for (let at = 0; at < sound.length; at += block) analyser.add([sound.slice(at, at + block)], at / rate);
      const { silenceRanges, peaks } = analyser.finish(3);
      expect(silenceRanges).toHaveLength(1);
      expect(silenceRanges[0]!.startSeconds).toBeCloseTo(1, 2);
      expect(silenceRanges[0]!.endSeconds).toBeCloseTo(2, 2);
      expect(peaks).toHaveLength(150);
    }
  });

  it('keeps what is between pauses, without slivers', () => {
    const silence = [
      { startSeconds: 0, endSeconds: 1 },
      { startSeconds: 1.2, endSeconds: 2 },
      { startSeconds: 4, endSeconds: 5 },
    ];
    expect(keepRanges(5, silence)).toEqual([{ startSeconds: 2, endSeconds: 4 }]);
  });
});

describe('render plan', () => {
  const time = (value: number) => ({ numerator: Math.round(value * 1000), denominator: 1000 });
  const clip = (id: string, assetId: string, start: number, length: number) => ({
    id,
    assetId,
    start: time(start),
    duration: time(length),
    inPoint: time(0),
    outPoint: time(length),
    effects: null,
  });
  const track = (id: string, kind: 'VIDEO' | 'AUDIO', orderIndex: number, clips: object[], muted = false) => ({ id, kind, name: id, orderIndex, muted, locked: false, clips });
  const composition = (...tracks: object[]) =>
    ({ id: 'c', name: 'Main', width: 1920, height: 1080, frameRate: { numerator: 30, denominator: 1 }, tracks }) as unknown as CompositionView;
  const asset = (id: string, kind: LocalMediaAsset['kind']) =>
    ({ id, kind, bindingStatus: 'available', durationSeconds: 60, previewUrl: 'blob:x' }) as LocalMediaAsset;

  it('shows the upper track over the lower one, and black in a gap', () => {
    const plan = planRender(
      composition(track('V1', 'VIDEO', 0, [clip('a', 'one', 0, 4), clip('c', 'one', 5, 1)]), track('V2', 'VIDEO', 2, [clip('b', 'two', 1, 1)])),
      [asset('one', 'VIDEO'), asset('two', 'VIDEO')],
    );
    expect(plan.totalFrames).toBe(180);
    expect(plan.pictures.map(({ startFrame, endFrame, clip: shown }) => [startFrame, endFrame, shown?.clipId ?? null])).toEqual([
      [0, 30, 'a'],
      [30, 60, 'b'],
      [60, 120, 'a'],
      [120, 150, null],
      [150, 180, 'c'],
    ]);
  });

  it('leaves muted tracks silent', () => {
    const plan = planRender(composition(track('A1', 'AUDIO', 0, [clip('a', 'one', 0, 2)], true), track('A2', 'AUDIO', 1, [clip('b', 'one', 0, 2)])), [asset('one', 'AUDIO')]);
    expect(plan.sounds).toHaveLength(1);
    expect(plan.sounds[0]).toMatchObject({ startSample: 0, endSample: 96_000, gain: 1 });
  });
});
