import type { TextMark } from '@acp/contracts';
import { markOf, wordsOf } from '../../../media-local/src/frame-layout';

/** Pure logic for words with a look of their own. The stored marks cover ranges of words; here every word has its own look. */
export type WordLook = Omit<TextMark, 'from' | 'to'>;

const isPlain = (look: WordLook) => Object.values(look).every((value) => value === undefined);
const same = (a: WordLook, b: WordLook) => a.color === b.color && a.font === b.font && a.size === b.size;

/** As many as a text can store. */
const MAX_MARKS = 40;

/** One range for every run of words that look alike. Undefined when no word is special. */
export function toMarks(looks: readonly WordLook[]): TextMark[] | undefined {
  const marks: TextMark[] = [];
  looks.forEach((look, i) => {
    if (isPlain(look)) return;
    const last = marks.at(-1);
    if (last && last.to === i - 1 && same(last, look)) last.to = i;
    else marks.push({ from: i, to: i, ...(JSON.parse(JSON.stringify(look)) as WordLook) });
  });
  return marks.length > 0 ? marks.slice(0, MAX_MARKS) : undefined;
}

export const looksOf = (text: string, marks: readonly TextMark[] | undefined): WordLook[] => wordsOf(text).map((_, i) => markOf(marks, i));

/** Changes the look of the chosen words. `null` makes them plain again. */
export function markWords(text: string, marks: readonly TextMark[] | undefined, words: ReadonlySet<number>, look: WordLook | null): TextMark[] | undefined {
  return toMarks(looksOf(text, marks).map((now, i) => (!words.has(i) ? now : look ? { ...now, ...look } : {})));
}

/** Keeps the looks on their words when the text is edited: those before and after the changed part stay where they are. */
export function moveMarks(before: string, after: string, marks: readonly TextMark[] | undefined): TextMark[] | undefined {
  if (!marks?.length) return undefined;
  const [old, now] = [wordsOf(before), wordsOf(after)];
  const looks = looksOf(before, marks);
  if (old.length === now.length) return toMarks(looks);
  let start = 0;
  while (start < Math.min(old.length, now.length) && old[start] === now[start]) start += 1;
  let end = 0;
  while (end < Math.min(old.length, now.length) - start && old.at(-1 - end) === now.at(-1 - end)) end += 1;
  return toMarks(now.map((_, i) => (i < start ? looks[i]! : i >= now.length - end ? looks[i - now.length + old.length]! : {})));
}

export function joinMarks(firstWords: number, first: readonly TextMark[] | undefined, second: readonly TextMark[] | undefined): { marks?: TextMark[] } {
  const marks = [...(first ?? []), ...(second ?? []).map((mark) => ({ ...mark, from: mark.from + firstWords, to: mark.to + firstWords }))];
  return marks.length > 0 && marks.length <= MAX_MARKS ? { marks } : {};
}
