import { describe, expect, it } from 'vitest';
import { buildAssDocument } from './captions-ass';
import { captionAt, captionLayout, cutPart, fontsFor, retimePart, shownParts, type TextPart, wordTimes } from './frame-layout';
import { toClipCaptions } from './transcribe';

const cue: TextPart = { startSeconds: 1, endSeconds: 3, text: 'now this is it', wordStarts: [1, 1.2, 2, 2.6], marks: [{ from: 1, to: 2, color: '#ff0000' }] };
const round = (values: readonly number[]) => values.map((value) => Number(value.toFixed(3)));

describe('words of a caption', () => {
  it('uses the times of speech, and an estimate when they do not fit the text', () => {
    expect(round(wordTimes(cue))).toEqual([0, 0.2, 1, 1.6]);
    const { wordStarts: _, ...old } = cue;
    const guess = wordTimes(old);
    expect(guess).toHaveLength(4);
    expect(wordTimes({ ...cue, wordStarts: [1, 2] })).toEqual(guess);
    // Words said at the same moment are still seen one after another, inside the caption.
    const rushed = wordTimes({ ...cue, wordStarts: [1, 3, 3, 3] });
    expect(rushed.every((at, i) => i === 0 || at > rushed[i - 1]!)).toBe(true);
    expect(rushed.at(-1)).toBeLessThan(2);
  });

  it('shows a few words at a time, with their own times and colours', () => {
    expect(shownParts(cue)).toEqual([cue]);
    const two = shownParts(cue, { wordsShown: 2 });
    expect(two.map(({ text, startSeconds, endSeconds }) => [text, ...round([startSeconds, endSeconds])])).toEqual([['now this', 1, 2], ['is it', 2, 3]]);
    expect(two.map((part) => part.marks)).toEqual([[{ from: 1, to: 1, color: '#ff0000' }], [{ from: 0, to: 0, color: '#ff0000' }]]);
    expect([0.9, 1, 1.3, 2.1, 2.99, 3].map((at) => captionAt([cue], { wordsShown: 1 }, at)?.text)).toEqual([undefined, 'now', 'this', 'is', 'it', undefined]);
  });

  it('puts words on the side of a cut where they are said', () => {
    const { before, after } = cutPart(cue, 1.9);
    expect([before!.text, before!.endSeconds, before!.wordStarts]).toEqual(['now this', 1.9, [1, 1.2]]);
    expect([after!.text, after!.startSeconds, after!.wordStarts, after!.marks]).toEqual(['is it', 1.9, [2, 2.6], [{ from: 0, to: 0, color: '#ff0000' }]]);
    expect(cutPart(cue, 2.9).after).toBeNull();
    const { wordStarts: _, ...old } = cue;
    expect(cutPart(old, 1.9)).toEqual({ before: { ...old, endSeconds: 1.9 }, after: { ...old, startSeconds: 1.9 } });
    expect(round(retimePart(cue, 0.5, 1).wordStarts!)).toEqual([1.5, 1.6, 2, 2.3]);
  });

  it('keeps a time for every word that was heard', () => {
    const words = 'so First, we are going to try something very long today'.split(' ').map((text, i) => ({ text, startSeconds: 2 + i * 0.25, endSeconds: 2.2 + i * 0.25 }));
    const cues = toClipCaptions(words, { inPointSeconds: 1, durationSeconds: 5 });
    expect(cues.flatMap((item) => item.text.split(' '))).toEqual(words.map((word) => word.text));
    expect(round(cues.flatMap((item) => item.wordStarts!))).toEqual(round(words.map((word) => word.startSeconds - 1)));
  });
});

describe('words in the FFmpeg text', () => {
  const lines = (style: object, own: TextPart = { ...cue, marks: [] }) =>
    buildAssDocument([{ preset: 'clean_lower', style, cues: [own] }]).split('\n').filter((line) => line.startsWith('Dialogue'));

  it('changes the highlight when the word is said', () => {
    expect(lines({ highlight: '#ffe14d' }).map((line) => line.split(',').slice(1, 3))).toEqual([
      ['0:00:01.00', '0:00:01.20'],
      ['0:00:01.20', '0:00:02.00'],
      ['0:00:02.00', '0:00:02.60'],
      ['0:00:02.60', '0:00:03.00'],
    ]);
  });

  it('lays a box behind the spoken word only, under the letters', () => {
    const made = lines({ highlightBox: '#00ff00' });
    expect(made).toHaveLength(8);
    expect(made[0]).toMatch(/^Dialogue: 1,.*\\alpha&HFF&}\{\\3a&H00&}now\{\\3a&HFF&} this is it$/);
    expect(made[1]).toMatch(/^Dialogue: 2,.*now this is it$/);
    expect(lines({ highlightBox: '#00ff00', box: { color: '#111111', opacity: 1 } })).toHaveLength(12);
  });

  it('writes chosen words in their own font, size and colour', () => {
    const own = { ...cue, marks: [{ from: 1, to: 1, color: '#ff0000', font: 'anton', size: 2 }] };
    expect(lines({}, own)[0]).toMatch(/now \{\\1c&H0000FF&}\{\\fnAnton\\fs[\d.]+\\b0}this\{\\fnInter\\fs45\\b0}\{\\1c&HFFFFFF&} is it$/);
    expect(fontsFor(own.text, undefined, captionLayout('clean_lower', { width: 1920, height: 1080 }).font, own.marks).map((font) => font.id)).toEqual(['inter', 'anton']);
  });
});
