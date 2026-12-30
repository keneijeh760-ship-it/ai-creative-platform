import { describe, expect, test } from 'vitest';
import { buildAssDocument } from './captions-ass';
import { CARDS, countedText, type Graphic, type GraphicItem, graphicItems, MARKS } from './graphics';

const measure = (text: string) => text.length * 0.55;
const wide = { width: 1920, height: 1080 };
const tall = { width: 1080, height: 1920 };
const items = (graphic: Graphic, text = 'One\nTwo\nThree\nFour', frame = wide, durationSeconds = 5) => graphicItems({ startSeconds: 0, durationSeconds, text, graphic }, frame, measure);
const at = (list: GraphicItem[], seconds: number) => list.filter((item) => seconds >= item.from && seconds < item.to);
const words = (list: GraphicItem[]) => list.flatMap((item) => (item.kind === 'text' ? [item.text] : []));
const box = (list: GraphicItem[]) => {
  const numbers = list.flatMap((item) => (item.kind === 'shape' ? item.outlines.flat() : []));
  const [x, y] = [numbers.filter((_, i) => i % 2 === 0), numbers.filter((_, i) => i % 2 === 1)];
  return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
};

describe('marks', () => {
  test.each(MARKS.map(({ id }) => id))('%s grows until its drawing time is over and then stays', (id) => {
    const list = items({ id, drawSeconds: 0.6 });
    const ink = (seconds: number) => at(list, seconds).reduce((sum, item) => sum + (item.kind === 'shape' ? item.outlines.flat().length : 0), 0);
    expect(ink(0.3)).toBeGreaterThan(0);
    expect(at(list, 0.61)).toEqual(at(list, 4.9));
    const [early, done] = [box(at(list, 0.1)), box(at(list, 1))];
    expect(early.right - early.left + early.bottom - early.top).toBeLessThan(id === 'brackets' ? Infinity : done.right - done.left + done.bottom - done.top);
  });

  test('a mark that takes longer than it is on still fits its time', () => {
    for (const item of items({ id: 'arrow', drawSeconds: 10 }, 'Arrow', wide, 0.5)) expect(item.to).toBeLessThanOrEqual(0.5);
  });
});

describe('cards', () => {
  test.each(CARDS.flatMap(({ id }) => [[id, wide], [id, tall]] as const))('%s stays inside the frame', (id, frame) => {
    const { left, right } = box(at(items({ id }, 'Quite a long line of words to put on a card\nSecond\nThird line of words\nFourth', frame), 4));
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(frame.width);
  });

  test('the items of a list come at their own times, and the numbers are there from the start', () => {
    const list = items({ id: 'list', times: [0.5, 2, 3] }, 'First\nSecond\nThird');
    expect(words(at(list, 0.1))).toEqual(['1', '2', '3']);
    expect(words(at(list, 2.5)).filter((text) => text.length > 1)).toEqual(['First', 'Second']);
  });

  test('a number counts up in the way it is written', () => {
    expect(countedText('$1,250.50 saved', 0, 0)).toBe('$0.00 saved');
    expect(countedText('$2,500.00', 0, 0.5)).toBe('$1,250.00');
    expect(countedText('3x', 0, 1)).toBe('3x');
    expect(countedText('no number', 0, 0.5)).toBe('no number');
    expect(countedText('-10', 0, 0.5)).toBe('-5');
  });

  test('one from a newer version draws nothing', () => {
    expect(items({ id: 'hologram' })).toEqual([]);
  });
});

test('a section of the export has only what is on in that section, on its own clock', () => {
  const cue = { startSeconds: 0, endSeconds: 1, text: 'First\nSecond', whole: { startSeconds: -2, endSeconds: 3 } };
  const lines = buildAssDocument([{ preset: 'title', cues: [cue], graphic: { id: 'list', times: [0.5, 2.5] } }], wide, measure).split('\n').filter((line) => line.startsWith('Dialogue'));
  expect(lines.some((line) => line.includes('First') && line.includes('0:00:00.00,0:00:01.00'))).toBe(true);
  expect(lines.some((line) => line.includes('Second') && line.includes('0:00:00.50,0:00:01.00'))).toBe(true);
  expect(lines.some((line) => line.includes('\\p4'))).toBe(true);
});
