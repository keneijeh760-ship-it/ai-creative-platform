import { describe, expect, it } from 'vitest';
import { colorKeyWords, joinMarks, keyColorOf, looksOf, markWords, moveMarks, recolorWords } from './wordMarks';

const red = { color: '#ff0000' };

describe('words with their own look', () => {
  it('stores one range for words that look alike, and nothing when all are plain', () => {
    const marks = markWords('one two three four', undefined, new Set([1, 2]), red);
    expect(marks).toEqual([{ from: 1, to: 2, ...red }]);
    const bigger = markWords('one two three four', marks, new Set([2]), { size: 2 });
    expect(bigger).toEqual([{ from: 1, to: 1, ...red }, { from: 2, to: 2, ...red, size: 2 }]);
    expect(markWords('one two three four', bigger, new Set([1, 2]), null)).toBeUndefined();
  });

  it('keeps looks on their words when the text is edited', () => {
    const marks = [{ from: 1, to: 1, ...red }];
    expect(moveMarks('buy this now', 'buy that now', marks)).toEqual(marks);
    expect(moveMarks('buy this now', 'please buy this now', marks)).toEqual([{ from: 2, to: 2, ...red }]);
    expect(moveMarks('buy this now', 'buy now', marks)).toBeUndefined();
    expect(looksOf('a b', joinMarks(1, undefined, [{ from: 0, to: 0, ...red }]).marks)).toEqual([{}, red]);
  });
});

describe('key words', () => {
  it('colors them, leaves words the user styled alone, and can change or remove the color', () => {
    const cues = [
      { text: 'I paid $500 for this' },
      { text: 'and we met Anna in Paris', marks: [{ from: 3, to: 3, size: 2 }] },
      { text: 'so that is it' },
    ];
    const colored = colorKeyWords(cues, '#00ff00');
    expect(colored[0]!.marks).toEqual([{ from: 2, to: 2, color: '#00ff00' }]);
    expect(colored[1]!.marks).toEqual([{ from: 3, to: 3, size: 2 }, { from: 5, to: 5, color: '#00ff00' }]);
    expect(colored[2]).toEqual(cues[2]);
    expect(keyColorOf(colored)).toBe('#00ff00');
    expect(keyColorOf(recolorWords(colored, '#00ff00', '#ff0000'))).toBe('#ff0000');
    expect(recolorWords(colored, '#00ff00', null)).toEqual(cues);
  });
});
