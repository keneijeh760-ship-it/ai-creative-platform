import { expect, it } from 'vitest';
import { planRecap, type RecapPiece } from './recap';

const joined = (pieces: RecapPiece[], from: number, to: number) => {
  let at = from;
  for (const piece of pieces) {
    expect(piece.at).toBe(at);
    expect(piece.length).toBeGreaterThan(0);
    at += piece.length;
  }
  expect(at).toBe(to);
};
const week = Array.from({ length: 40 }, (_, i) => ({ assetId: `c${i}`, seconds: 1 + (i % 3) * 0.1 }));

it('opens with tiny pieces of every part in order, then shows the clips one after another until the voice ends', () => {
  const plan = planRecap(week, { assetId: 'voice', seconds: 44.2 }, 3.6);
  joined(plan.opening, 0, 108);
  joined(plan.main, 108, 1326);
  expect(plan.opening.length).toBeGreaterThan(30);
  expect(plan.opening.every(({ length }) => length <= 4)).toBe(true);
  const order = plan.opening.map(({ assetId }) => Number(assetId.slice(1)));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(new Set(plan.main.map(({ assetId }) => assetId)).size).toBe(40);
  for (const piece of [...plan.opening, ...plan.main]) expect(piece.from + piece.length).toBeLessThanOrEqual(Math.floor(week[Number(piece.assetId.slice(1))]!.seconds * 30));
});

it('never flickers when the clips are only a little too short for the voice', () => {
  for (const seconds of [42.9, 43.1, 43.4, 44.5, 46, 60]) {
    const plan = planRecap(Array.from({ length: 40 }, (_, i) => ({ assetId: `c${i}`, seconds: 1 })), { assetId: 'voice', seconds }, 3);
    joined(plan.main, 90, Math.floor(seconds * 30));
    expect(Math.min(...plan.main.map(({ length }) => length))).toBeGreaterThanOrEqual(14);
  }
});

it('keeps a dark start and an end card out of the opening', () => {
  const plan = planRecap([{ assetId: 'a', seconds: 60, lit: { from: 1, to: 55 } }], { assetId: 'a', seconds: 60 }, 3.5);
  joined(plan.opening, 0, 105);
  expect(Math.min(...plan.opening.map(({ from }) => from))).toBeGreaterThanOrEqual(30);
  expect(Math.max(...plan.opening.map(({ from, length }) => from + length))).toBeLessThanOrEqual(55 * 30);
});

it('keeps lips and words together when one video is both the picture and the voice', () => {
  const plan = planRecap([{ assetId: 'a', seconds: 56 }], { assetId: 'a', seconds: 56 }, 4);
  expect(plan.main).toEqual([{ assetId: 'a', at: 120, from: 120, length: 1560 }]);
});

it('starts the clips again when they are too short, leaves some out when there are too many, and says what cannot be done', () => {
  const short = planRecap([{ assetId: 'a', seconds: 5 }, { assetId: 'b', seconds: null }], { assetId: 'v', seconds: 20 }, 3);
  joined(short.main, 90, 600);
  expect(short.repeatsAfter).toBe(11);
  const many = planRecap(Array.from({ length: 90 }, (_, i) => ({ assetId: `c${i}`, seconds: 3 })), { assetId: 'v', seconds: 13 }, 3);
  expect(many.main).toHaveLength(20);
  expect(() => planRecap([], null, 3)).toThrow('long enough');
  expect(() => planRecap(week, { assetId: 'v', seconds: 4 }, 3.6)).toThrow('too short');
});
