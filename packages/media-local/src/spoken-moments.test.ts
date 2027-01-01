import { describe, expect, it } from 'vitest';
import { findSaid, timeVisuals, wordsOnTimeline } from './spoken-moments';

const say = (text: string, from: number) => text.split(' ').map((word, i) => ({ text: word, startSeconds: from + i * 0.5, endSeconds: from + i * 0.5 + 0.4 }));

describe('wordsOnTimeline', () => {
  it('follows cuts, order and speed, and leaves out what was cut', () => {
    const words = new Map([['a', say('one two three four', 0)]]);
    const clips = [
      { assetId: 'a', start: 3, duration: 1, inPoint: 0, speed: 1 },
      { assetId: 'a', start: 0, duration: 0.5, inPoint: 1, speed: 2 },
      { assetId: 'a', start: 9, duration: 1, inPoint: 0, speed: 0 },
    ];
    const heard = wordsOnTimeline(clips, words);
    expect(heard.map((word) => word.text)).toEqual(['three', 'four', 'one', 'two']);
    expect(heard[1]!.startSeconds).toBeCloseTo(0.25);
    expect(heard[2]!.startSeconds).toBeCloseTo(3);
  });
});

describe('findSaid', () => {
  it('does not mind capitals, punctuation and accents, and can look further on', () => {
    const words = [...say('Save $5,000, now.', 0), ...say('SAVE more. Café', 4)];
    expect(findSaid(words, 'save 5000')).toMatchObject({ startSeconds: 0, endSeconds: 0.9 });
    expect(findSaid(words, 'save', 1)?.startSeconds).toBe(4);
    expect(findSaid(words, 'cafe')?.startSeconds).toBe(5);
    expect(findSaid(words, 'save later')).toBeNull();
    expect(findSaid(words, '...')).toBeNull();
  });
});

describe('timeVisuals', () => {
  const words = [...say('first tip is sleep', 1), ...say('second tip is water and sleep', 6)];
  it('comes on the word, leaves with the last word, and never touches the next one', () => {
    const times = timeVisuals(words, [{ onWords: 'first tip' }, { onWords: 'sleep', untilWords: 'second tip' }, { onWords: 'water' }], 20);
    expect(times[0]!.start).toBeCloseTo(0.92);
    expect(times[0]!.end).toBeCloseTo(2.32);
    expect(times[1]!.end).toBeCloseTo(6.9);
    expect(times[2]!.end - times[2]!.start).toBeCloseTo(2.2);
  });
  it('refuses words that are not said, and two things at once', () => {
    expect(() => timeVisuals(words, [{ onWords: 'coffee' }], 20)).toThrow('"coffee" is not said.');
    expect(() => timeVisuals(words, [{ onWords: 'water' }, { onWords: 'first tip' }], 20)).toThrow('after the visual before it');
    expect(() => timeVisuals(words, [{ onWords: 'first' }, { onWords: 'tip' }], 20)).toThrow('less than a second');
  });
});
