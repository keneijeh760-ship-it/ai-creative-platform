import { expect, test } from 'vitest';
import { findSceneCuts, LOOK } from './scene-cuts';

/** A made-up shot: soft shapes that belong to `shot` and move by `speed` points in a frame. */
function picture(shot: number, move: number): number[] {
  return Array.from({ length: LOOK.width * LOOK.height * 3 }, (_, i) => {
    const point = Math.floor(i / 3);
    const [x, y] = [(point % LOOK.width) + move, Math.floor(point / LOOK.width)];
    return 128 + 100 * Math.sin(x / 5 + shot * 2.1 + (i % 3)) * Math.cos(y / 4 + shot * 1.3);
  });
}
const film = (starts: number[], speed: number, hold = 1) => async (frame: number) => {
  const shown = Math.floor(frame / hold) * hold;
  return picture(starts.filter((start) => start <= frame).length, shown * speed);
};

test('every cut is found on its exact frame, also with movement and with shots close together', async () => {
  const cuts = [31, 90, 97, 200];
  for (const speed of [0, 0.1, 0.3]) expect(await findSceneCuts(300, 8, film(cuts, speed))).toEqual(cuts);
});

test('movement alone is not a cut, also when the film has fewer frames than the timeline', async () => {
  expect(await findSceneCuts(300, 8, film([], 0.5))).toEqual([]);
  expect(await findSceneCuts(300, 8, film([], 0.3, 2))).toEqual([]);
  expect(await findSceneCuts(300, 8, film([120], 0.2, 2))).toEqual([120]);
});

test('a flash and a slow fade are not cuts', async () => {
  const white = Array.from({ length: LOOK.width * LOOK.height * 3 }, () => 255);
  const steady = film([], 0);
  expect(await findSceneCuts(200, 8, async (frame) => (frame === 60 || frame === 61 ? white : steady(frame)))).toEqual([]);
  const [a, b] = [picture(0, 0), picture(1, 0)];
  expect(await findSceneCuts(200, 8, async (frame) => a.map((value, i) => value + (b[i]! - value) * Math.min(1, Math.max(0, (frame - 80) / 30))))).toEqual([]);
});

test('a clip of one or two frames is no problem', async () => {
  expect(await findSceneCuts(1, 8, film([], 0))).toEqual([]);
  expect(await findSceneCuts(2, 8, film([1], 0))).toEqual([1]);
});
