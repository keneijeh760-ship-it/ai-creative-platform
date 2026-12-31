import { describe, expect, it } from 'vitest';
import { LOOPS, MOVES, shownKeys } from './moves';
import { keyframeAt } from './visual-effects';

const layout = { x: 0.7, y: 0.3, scale: 0.4, opacity: 0.8 };
const own = { x: 0.7, y: 0.3, scale: 0.4, opacity: 0.8 };
const near = (key: object, wanted: object) => Object.entries(wanted).forEach(([name, value]) => expect((key as Record<string, number>)[name], name).toBeCloseTo(value as number, 3));

describe('ways to come in, go out and keep moving', () => {
  it('ends every move in the place of the picture, and starts it out of sight', () => {
    for (const { id } of MOVES) {
      const keys = shownKeys({ layout, moves: { in: { id, seconds: 1 }, out: { id, seconds: 0.5 } } }, 4)!;
      for (const middle of [1, 2, 3.5]) near(keyframeAt(keys, middle), own);
      for (const end of [keys[0]!, keys.at(-1)!]) {
        const gone = end.opacity < 0.01 || end.x + end.scale / 2 <= 0 || end.x - end.scale / 2 >= 1 || end.y + end.scale / 2 <= 0 || end.y - end.scale / 2 >= 1;
        expect(gone, id).toBe(true);
      }
      keys.forEach((key, i) => i > 0 && expect(key.at).toBeGreaterThan(keys[i - 1]!.at));
    }
  });

  it('starts and ends each round of a loop alike, and works together with keyframes', () => {
    for (const loop of LOOPS) {
      const [a, b] = [loop.at(0), loop.at(1)];
      for (const key of Object.keys(a) as (keyof typeof a)[]) expect(a[key]).toBeCloseTo(b[key]!, 6);
    }
    const keyframes = [{ at: 0, x: 0.2, y: 0.5, scale: 0.4, opacity: 1 }, { at: 4, x: 0.8, y: 0.5, scale: 0.4, opacity: 1 }];
    const keys = shownKeys({ layout, keyframes, moves: { in: { id: 'fade', seconds: 1 }, loop: 'float' } }, 4)!;
    near(keyframeAt(keys, 2), { x: 0.5, scale: 0.4, opacity: 1 });
    expect(keyframeAt(keys, 0.5).opacity).toBeCloseTo(0.5, 2);
  });

  it('shortens moves that do not fit, and leaves unknown ones and clips that fill the frame alone', () => {
    const keys = shownKeys({ layout, moves: { in: { id: 'fade', seconds: 3 }, out: { id: 'fade', seconds: 1 } } }, 2)!;
    near(keyframeAt(keys, 1.5), own);
    expect(shownKeys({ layout, moves: { in: { id: 'from_the_future', seconds: 1 } } }, 2)).toBeUndefined();
    expect(shownKeys({ moves: { loop: 'float' } }, 2)).toBeUndefined();
  });
});
