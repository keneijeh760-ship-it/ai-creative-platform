import type { TimelineWord } from './speech-edit';

/** Finds parts of a long talk that make sense on their own. Counted, not understood: it goes by sentences, pauses and first words. */

export interface ShortIdea {
  start: number;
  end: number;
  text: string;
  /** The first sentence. */
  name: string;
}

const SHORTEST = 15;
const LONGEST = 60;
const BEST = 32;
const NAME_CHARACTERS = 60;
/** Quiet kept before the first and after the last word. */
const LEAD = 0.15;

interface Sentence {
  words: TimelineWord[];
  start: number;
  end: number;
  text: string;
  pauseBefore: number;
}

/** A pause ends a sentence too, because speech that was written down can lack full stops. */
function sentencesOf(words: readonly TimelineWord[]): Sentence[] {
  const sentences: Sentence[] = [];
  let open: TimelineWord[] = [];
  let lastEnd = -Infinity;
  const close = () => {
    if (open.length === 0) return;
    const start = open[0]!.start;
    const end = Math.max(...open.map((word) => word.end));
    sentences.push({ words: open, start, end, text: open.map((word) => word.text).join(' '), pauseBefore: start - lastEnd });
    lastEnd = end;
    open = [];
  };
  for (const word of words) {
    if (open.length > 0 && word.start - open.at(-1)!.end > 0.9) close();
    open.push(word);
    if (/[.!?…。！？]["'”’)]?$/.test(word.text)) close();
  }
  close();
  return sentences;
}

/** Needs what was said before. */
const LEANS_BACK = /^(and|but|or|so|because|also|then|that|this|these|those|it|it's|he|she|they|which|yeah|yes|no|okay|ok|um|uh|well|anyway|like)\b/i;
const HOOK = /\b(how|why|what if|never|always|secret|mistakes?|biggest|best|worst|first|stop|imagine|nobody|everyone|truth|wrong|learned|changed|the reason|the problem|the thing is|here's|free|money|easy|easiest)\b/i;

function rate(run: readonly Sentence[], after: Sentence | undefined): number {
  const [first, last] = [run[0]!, run.at(-1)!];
  const seconds = last.end - first.start;
  const words = run.flatMap((sentence) => sentence.words);
  let score = -Math.abs(seconds - BEST) / 15;
  if (LEANS_BACK.test(first.text)) score -= 3;
  if (/[?？]["')]?$/.test(first.text)) score += 2;
  if (HOOK.test(first.text)) score += 2;
  if (/\p{N}/u.test(first.text)) score += 1;
  if (first.words.length < 4) score -= 1;
  score += Math.min(1.5, Math.max(0, first.pauseBefore)) + Math.min(1.5, after ? Math.max(0, after.pauseBefore) : 1.5);
  if (!/[.!?…。！？]["'”’)]?$/.test(last.text)) score -= 1.5;
  if (after && /^(because|so that|which)\b/i.test(after.text)) score -= 1;
  // Long pauses inside make a short video slow. Lively talk is about two and a half words a second.
  const quiet = run.slice(1).reduce((sum, sentence) => sum + Math.max(0, sentence.pauseBefore - 0.5), 0);
  score -= (quiet / seconds) * 10;
  score += Math.min(1, words.length / seconds / 2.5);
  return score;
}

/** Up to `most` parts of 15 to 60 seconds in timeline order. They do not overlap. */
export function suggestShorts(words: readonly TimelineWord[], most = 5): ShortIdea[] {
  const sentences = sentencesOf(words);
  const ideas: { from: number; to: number; score: number }[] = [];
  sentences.forEach((first, from) => {
    for (let to = from; to < sentences.length && sentences[to]!.end - first.start <= LONGEST - 2 * LEAD; to++) {
      if (sentences[to]!.end - first.start >= SHORTEST) ideas.push({ from, to, score: rate(sentences.slice(from, to + 1), sentences[to + 1]) });
    }
  });
  const chosen: typeof ideas = [];
  for (const idea of ideas.sort((a, b) => b.score - a.score || a.from - b.from)) {
    if (chosen.length === most) break;
    if (chosen.every((other) => idea.to < other.from || idea.from > other.to)) chosen.push(idea);
  }
  return chosen
    .sort((a, b) => a.from - b.from)
    .map(({ from, to }) => {
      const run = sentences.slice(from, to + 1);
      const before = sentences[from - 1]?.end ?? 0;
      const [first, last] = [run[0]!, run.at(-1)!];
      const next = sentences[to + 1]?.start ?? Infinity;
      const name = first.text.length <= NAME_CHARACTERS ? first.text : `${first.text.slice(0, NAME_CHARACTERS).replace(/\s+\S*$/, '')}...`;
      return {
        // Never into the words of a neighbour.
        start: Math.max(0, first.start - Math.min(LEAD, Math.max(0, first.start - before) / 2)),
        end: last.end + Math.min(LEAD, Math.max(0, next - last.end) / 2),
        text: run.map((sentence) => sentence.text).join(' '),
        name,
      };
    });
}
