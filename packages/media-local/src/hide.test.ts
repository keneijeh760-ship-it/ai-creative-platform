import { expect, test } from 'vitest';
import type { Face } from './faces';
import { type Box, coverGrid, coversAt, followCovers, type Hide, needsNewSearch } from './hide';

const face = (x: number, y = 0.5): Face => ({ x, y, width: 0.1, height: 0.1, sure: 0.9 });
const FILE = 'a';
let made = 0;
const hidden = (looks: { at: number; faces: Face[] }[]): Hide => ({ style: 'blur', assetId: FILE, covers: followCovers(looks, () => `c${++made}`) });
const covers = (box: Box, { x, y, width, height }: Face) => box.x <= x - width / 2 && box.y <= y - height / 2 && box.x + box.width >= x + width / 2 && box.y + box.height >= y + height / 2;

test('a moving face is covered in every look and in between', () => {
  const at = (seconds: number) => face(0.2 + 0.5 * Math.sin(seconds) ** 2);
  const looks = Array.from({ length: 31 }, (_, i) => ({ at: 5 + i / 6, faces: [at(i / 6)] }));
  const hide = hidden(looks);
  expect(hide.covers.length).toEqual(1);
  expect(hide.covers[0]!.keys.length < looks.length * 2).toBe(true);
  for (let t = 0; t <= 5; t += 0.01) expect(covers(coversAt(hide, FILE, 5 + t)[0]!, at(t)), `at ${t}`).toBe(true);
});

test('a lost face stays covered, larger, until it is found and to both ends', () => {
  const looks = Array.from({ length: 20 }, (_, i) => ({ at: i / 5, faces: i >= 3 && i < 8 ? [face(0.3)] : i >= 12 && i < 16 ? [face(0.7)] : [] }));
  const hide = hidden(looks);
  expect(hide.covers.length).toEqual(1);
  const box = (t: number) => coversAt(hide, FILE, t)[0]!;
  const usual = box(1.2).width;
  for (const t of [0, 0.3, 1.9, 2.1, 3.4, 3.8]) expect(box(t).width > usual * 1.2, `at ${t}`).toBe(true);
  for (const x of [0.3, 0.5, 0.7]) expect(covers(box(2), face(x))).toBe(true);
});

test('two faces get a cover each, also when they come close', () => {
  const looks = Array.from({ length: 10 }, (_, i) => ({ at: i / 5, faces: [face(0.2 + i * 0.02), face(0.8 - i * 0.02)] }));
  const hide = hidden(looks);
  expect(hide.covers.length).toEqual(2);
  for (const { at, faces } of looks) for (const one of faces) expect(coversAt(hide, FILE, at).some((box) => covers(box, one))).toBe(true);
});

test('outside the searched part and in another file the cover is larger, and that is reported', () => {
  const hide = hidden(Array.from({ length: 10 }, (_, i) => ({ at: 2 + i / 5, faces: [face(0.2 + i * 0.05)] })));
  expect(coversAt(hide, FILE, 1)[0]!.width > coversAt(hide, FILE, 2)[0]!.width).toBe(true);
  const other = coversAt(hide, 'reversed copy', 1)[0]!;
  expect(covers(other, face(0.2)) && covers(other, face(0.65))).toBe(true);
  expect(needsNewSearch(hide, FILE, 2, 3.8)).toEqual(false);
  expect(needsNewSearch(hide, FILE, 1, 3.8)).toEqual(true);
  expect(needsNewSearch(hide, 'reversed copy', 2, 3.8)).toEqual(true);
});

test('a face found in a still picture is reported and covered wider when another file takes its place', () => {
  const hide = hidden([{ at: 0, faces: [face(0.5)] }]);
  expect(needsNewSearch(hide, FILE, 0, 5)).toEqual(false);
  expect(needsNewSearch(hide, 'other', 0, 5)).toEqual(true);
  expect(coversAt(hide, 'other', 0)[0]!.width > coversAt(hide, FILE, 0)[0]!.width).toBe(true);
});

test('a fixed area never changes, and little is left under a cover', () => {
  const hide: Hide = { style: 'blocks', assetId: FILE, covers: [{ id: 'x', kind: 'area', keys: [[0, 0.1, 0.1, 0.2, 0.2]] }] };
  for (const file of [FILE, 'other']) expect(coversAt(hide, file, 99)).toEqual(coversAt(hide, FILE, 0));
  expect(coverGrid(hide, { width: 1000, height: 1000 })).toEqual({ columns: 25, rows: 25 });
});
