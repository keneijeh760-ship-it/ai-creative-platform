import { expect, it } from 'vitest';
import { clipAt, OPENING, split, trim } from './timeline';

it('splits at the playhead without losing or repeating footage', () => {
  const clips = split(OPENING, 2)!;
  expect(clips).toHaveLength(5);
  expect(clips[0]).toMatchObject({ start: 0, length: 2, offset: 1.2 });
  expect(clips[1]).toMatchObject({ start: 2, offset: 3.2 });
  expect(clips[1]!.length).toBeCloseTo(2.6);
  expect(split(OPENING, 0.1)).toBeNull();
});

it('stops a trim at the neighbour, at the footage and before the clip disappears', () => {
  expect(trim(OPENING, 2, 'start', 0)[1]!.start).toBe(4.6);
  expect(trim(OPENING, 2, 'end', 0)[1]!.length).toBeCloseTo(0.4);
  const alone = OPENING.filter((clip) => clip.id === 1);
  expect(trim(alone, 1, 'end', 99)[0]!.length).toBeCloseTo(6.8);
});

it('shows nothing in a gap', () => {
  expect(clipAt(OPENING.filter((clip) => clip.id !== 2), 5)).toBeUndefined();
});
