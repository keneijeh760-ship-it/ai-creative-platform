import type { TextMark } from '@acp/contracts';
import { markOf, wordsOf } from '../../../media-local/src/frame-layout';
import { capitalsAreNames, ENDS, keyWords } from '../../../media-local/src/key-words';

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

interface Marked {
  text: string;
  marks?: TextMark[];
}

/** Has a color and nothing else, as key words get it. */
const onlyColored = (look: WordLook) => look.color !== undefined && look.font === undefined && look.size === undefined;

function mapLooks<T extends Marked>(cues: readonly T[], change: (looks: WordLook[], cue: T, index: number) => WordLook[]): T[] {
  return cues.map((cue, index) => {
    const { marks: _marks, ...rest } = cue;
    const marks = toMarks(change(looksOf(cue.text, cue.marks), cue, index));
    return { ...rest, ...(marks ? { marks } : {}) } as T;
  });
}

/** Colors the key words of every caption. Words that already have a look of their own keep it. */
export function colorKeyWords<T extends Marked>(cues: readonly T[], color: string): T[] {
  const names = capitalsAreNames(cues.flatMap((cue) => wordsOf(cue.text)));
  return mapLooks(cues, (looks, cue, index) => {
    const before = cues[index - 1]?.text;
    const keys = new Set(keyWords(wordsOf(cue.text), { opens: before === undefined || ENDS.test(before.trim()), names }));
    return looks.map((look, i) => (keys.has(i) && isPlain(look) ? { color } : look));
  });
}

/** The color that key words have now: the one most single words are colored with. */
export function keyColorOf(cues: readonly Marked[]): string | null {
  const counts = new Map<string, number>();
  for (const { text, marks } of cues) {
    if (!marks) continue;
    for (const look of looksOf(text, marks)) if (onlyColored(look)) counts.set(look.color!, (counts.get(look.color!) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Gives the words in one color another one. Null makes them plain. */
export const recolorWords = <T extends Marked>(cues: readonly T[], from: string, to: string | null): T[] =>
  mapLooks(cues, (looks) => looks.map((look) => (onlyColored(look) && look.color === from ? (to ? { color: to } : {}) : look)));
