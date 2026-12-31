import { expect, test } from 'vitest';
import { cropStyle, zoomStyle } from './cropStyle';

const numbers = (text: string) => [...text.matchAll(/-?[\d.]+/g)].map(Number);

test('the kept part fills the frame, and only it shows', () => {
  const frame = { width: 1920, height: 1080 };
  const shown = cropStyle(frame, frame, { left: 0.5, top: 0.5, right: 0, bottom: 0 })!;
  expect(numbers(shown.transform)).toEqual([2, -25, -25]);
  expect(numbers(shown.clip)).toEqual([50, 0, 0, 50]);
  expect(numbers(shown.mask['mask-position']!)).toEqual([100, 100]);
  // An upright picture lies between two black bars, which are not part of it.
  const upright = cropStyle({ width: 1080, height: 1920 }, frame, { left: 0, top: 0.25, right: 0, bottom: 0.25 })!;
  expect(numbers(upright.transform)).toEqual([2, 0, 0]);
  expect(numbers(upright.clip)).toEqual([25, 34.1797, 25, 34.1797]);
  expect(cropStyle(frame, frame, undefined)).toBeNull();
});

test('a zoom to a corner is the same about the middle', () => {
  expect(numbers(zoomStyle({ x: 1, y: 0, scale: 2 }))).toEqual([-50, 50, 2]);
  expect(zoomStyle({ x: 0.5, y: 0.5, scale: 1 })).toBe('');
});
