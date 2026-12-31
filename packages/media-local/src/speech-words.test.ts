import { describe, expect, it } from 'vitest';
import { capitalsAreNames, keyWords } from './key-words';
import { cutsToCheck, isFiller, placeWords, searchWords, type TimelineWord } from './speech-edit';
import { suggestShorts } from './speech-shorts';

const picked = (text: string, opens = true) => {
  const words = text.split(' ');
  return keyWords(words, { opens, names: capitalsAreNames(words) }).map((i) => words[i]);
};

describe('key words', () => {
  it('finds numbers, prices, names and strong words in several languages', () => {
    expect(picked('We grew sales by 40% last year')).toEqual(['40%']);
    expect(picked('Then we flew to Lisbon with 200 euros')).toEqual(['Lisbon', '200']);
    expect(picked('You should never do that')).toEqual(['never']);
    expect(picked('Esto es gratis para todos los clientes')).toEqual(['gratis', 'todos']);
    expect(picked('Das ist ein großer Fehler gewesen, glaube ich')).toEqual(['Fehler']);
    expect(picked('그래서 우리는 3배 성장했습니다')).toEqual(['3배']);
  });

  it('stays quiet when a capital says nothing, and never marks more than two', () => {
    expect(picked('The house is over there')).toEqual([]);
    expect(picked('THIS IS HOW WE DO IT')).toEqual([]);
    expect(picked('Der Hund und die Katze im Garten der Familie')).toEqual([]);
    expect(picked('1 2 3 4 5 6 7 8 9 10')).toHaveLength(2);
    expect(picked('Anna said so', false)).toEqual(['Anna']);
  });
});

/** Sentences of ten words at about 2.5 words a second. */
function talk(sentences: string[], pause = 0.4): TimelineWord[] {
  let at = 0;
  let index = 0;
  return sentences.flatMap((sentence) => {
    at += pause;
    return sentence.split(' ').map((text) => {
      const word = { key: `c:${index}`, text, start: at, end: at + 0.35, assetId: 'a', index: index++, clipId: 'c', clipStart: 0, clipEnd: 1e4 };
      at += 0.4;
      return word;
    });
  });
}

describe('parts for short videos', () => {
  const words = talk(Array.from({ length: 60 }, (_, i) => (i % 8 === 0 ? `How do you never lose money on idea number ${i}?` : `and this goes on about the same thing for ${i}.`)));

  it('gives three to five whole parts of 15 to 60 seconds that do not overlap', () => {
    const ideas = suggestShorts(words);
    expect(ideas.length).toBeGreaterThanOrEqual(3);
    expect(ideas.length).toBeLessThanOrEqual(5);
    ideas.forEach((idea, i) => {
      expect(idea.end - idea.start).toBeGreaterThanOrEqual(15);
      expect(idea.end - idea.start).toBeLessThanOrEqual(60);
      expect(idea.text).toMatch(/^How .*\.$|^How .*\?$/);
      if (i > 0) expect(idea.start).toBeGreaterThanOrEqual(ideas[i - 1]!.end);
      for (const word of words) expect(word.end <= idea.start || word.start >= idea.start).toBe(true);
      for (const word of words) expect(word.end <= idea.end || word.start >= idea.end).toBe(true);
    });
  });

  it('finds nothing in a talk that is too short', () => {
    expect(suggestShorts(words.slice(0, 20))).toEqual([]);
  });

  it('knows sounds of thinking from words', () => {
    expect(['Um,', 'uh', 'Uhm', 'er', 'Hmm.', 'mm'].every(isFiller)).toBe(true);
    expect(['a', 'her', 'I', 'us', 'hum', 'umbrella', 'era', 'me'].some(isFiller)).toBe(false);
  });

  it('searches across words, without accents or capitals', () => {
    const said = talk(['The Café is open, come in.']);
    expect(searchWords(said, 'cafe is op')).toEqual([{ from: 1, to: 3 }]);
    expect(searchWords(said, 'closed')).toEqual([]);
  });
});

it('says where a cut may be wrong, in times after the cuts', () => {
  const time = (value: number) => ({ numerator: value, denominator: 1 });
  const clip = { id: 'c', assetId: 'a', start: time(0), duration: time(20), inPoint: time(0), effects: null };
  const heard = [['We', 0, 0.3], ['um', 0.3, 0.6], ['said', 0.6, 3], ['it', 9, 9.2], ['twice', 9.2, 9.6]].map(([text, startSeconds, endSeconds]) => ({ text, startSeconds, endSeconds }) as { text: string; startSeconds: number; endSeconds: number });
  const words = placeWords({ tracks: [{ name: 'V1', kind: 'VIDEO', muted: false, sortIndex: 0, clips: [clip] }] }, [{ id: 'a', kind: 'VIDEO', fileName: 'talk.mp4' }], new Map([['a', heard]]));
  expect(words.map((word) => word.unsure === true)).toEqual([false, false, true, false, false]);
  expect(cutsToCheck([{ start: 0.3, end: 0.6 }, { start: 9, end: 9.2 }], words)).toEqual([0.3]);
  expect(cutsToCheck([{ start: 0, end: 0.2 }, { start: 2, end: 2.5 }], words)).toEqual([1.8]);
});
