import { expect, it } from 'vitest';
import { logMel, quietPlace, reader, SAMPLE_RATE, withoutLoop } from '../whisper';

it('ends a part of 28 s in the quiet, and gives each tone its own band', () => {
  const tone = Float32Array.from({ length: 40 * SAMPLE_RATE }, (_, i) => (i > 20 * SAMPLE_RATE && i < 20.5 * SAMPLE_RATE ? 0 : 0.3 * Math.sin((2 * Math.PI * 1000 * i) / SAMPLE_RATE)));
  const place = quietPlace(tone) / SAMPLE_RATE;
  expect(place).toBeGreaterThanOrEqual(20);
  expect(place).toBeLessThanOrEqual(20.5);
  const mel = logMel(tone.subarray(0, SAMPLE_RATE));
  const at = (frame: number) => Array.from({ length: 80 }, (_, band) => mel[band * 3000 + frame]!);
  const loudest = at(50).indexOf(Math.max(...at(50)));
  // 1000 Hz is 15 of the 45.2 mels up to 8000 Hz, which are 81 steps.
  expect(Math.abs(loudest - (15 / 45.25) * 81)).toBeLessThan(2);
  expect(Math.max(...at(2000))).toBeLessThan(Math.max(...at(50)));
});

it('stops a loop of the model, keeps what people really repeat, and reads letters of two tokens', () => {
  expect(withoutLoop([1, 2, 3, 2, 3, 4])).toBe(6);
  expect(withoutLoop([9, 1, 2, 3, 1, 2, 3, 1, 2, 3, 1, 2, 3])).toBeLessThan(8);
  const read = reader(['Ġcaf', 'Ã', '©']);
  expect(read([0, 1, 2])).toBe(' café');
  expect(read([0, 1])).toContain('\uFFFD');
});
