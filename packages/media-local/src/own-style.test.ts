import { expect, it } from 'vitest';
import { describeOwnStyle, fastOpening, type WatchedVideo } from './own-style';

const video = (over: Partial<WatchedVideo> = {}): WatchedVideo => ({ length: 40, watched: 40, cuts: Array.from({ length: 19 }, (_, i) => (i + 1) * 2), opening: null, upright: true, ...over });

it('says what most of the edited videos share', () => {
  expect(describeOwnStyle([video(), video({ length: 50 }), video({ upright: false })])).toEqual(['Cuts about every 2 s', 'Videos are about 40 seconds long', 'Upright videos (9:16)']);
});

it('leaves recordings that nobody cut out of it', () => {
  expect(describeOwnStyle([video({ cuts: [] }), video({ cuts: [3, 30] })])).toEqual([]);
  expect(describeOwnStyle([video({ cuts: [], length: 300 }), video()])[1]).toBe('Videos are about 40 seconds long');
});

it('finds a fast opening, and takes neither a moving camera nor normal cuts for one', () => {
  const film = (cuts: number[], moving: number) => Array.from({ length: 300 }, (_, frame) => (cuts.includes(frame) ? 0.2 : moving));
  const fast = Array.from({ length: 30 }, (_, i) => (i + 1) * 3);
  expect(fastOpening(film([...fast, 120, 150], 0.02), 30)).toEqual({ seconds: 3, pieces: 30 });
  expect(fastOpening(film([30, 60, 90, 120], 0.02), 30)).toBeNull();
  expect(fastOpening(film([], 0.04), 30)).toBeNull();
  expect(describeOwnStyle([video({ opening: { seconds: 3, pieces: 30 } })])[1]).toBe('Opens with a fast montage of tiny clips for about 3 seconds');
});
