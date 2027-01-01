import type { TranscriptWord } from './caption-lines';

/** Ties a picture, a card or the music to words that are said, so that nobody has to guess a time. Pure. */

export interface SpokenClip {
  assetId: string;
  start: number;
  duration: number;
  inPoint: number;
  speed: number;
}

const plain = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

/** What is heard on the timeline, in order, in times of the timeline. Words that were cut out are not in it. */
export function wordsOnTimeline(clips: readonly SpokenClip[], words: ReadonlyMap<string, readonly TranscriptWord[]>): TranscriptWord[] {
  return [...clips]
    .sort((a, b) => a.start - b.start)
    .flatMap((clip) =>
      clip.speed <= 0
        ? []
        : (words.get(clip.assetId) ?? []).flatMap((word) => {
            const at = (source: number) => clip.start + (source - clip.inPoint) / clip.speed;
            const middle = at((word.startSeconds + word.endSeconds) / 2);
            if (middle < clip.start || middle >= clip.start + clip.duration) return [];
            return [{ text: word.text, startSeconds: Math.max(clip.start, at(word.startSeconds)), endSeconds: Math.min(clip.start + clip.duration, at(word.endSeconds)) }];
          }),
    );
}

/** The first time these words are said one after another, from `after` on. */
export function findSaid(words: readonly TranscriptWord[], phrase: string, after = 0): { startSeconds: number; endSeconds: number } | null {
  const wanted = phrase.split(/\s+/).map(plain).filter(Boolean);
  if (wanted.length === 0) return null;
  const heard = words.map((word) => ({ ...word, text: plain(word.text) })).filter((word) => word.text && word.startSeconds >= after - 1e-6);
  for (let i = 0; i + wanted.length <= heard.length; i += 1)
    if (wanted.every((word, j) => heard[i + j]!.text === word)) return { startSeconds: heard[i]!.startSeconds, endSeconds: heard[i + wanted.length - 1]!.endSeconds };
  return null;
}

/** A little before the word, because the eye needs a moment. */
const EARLY = 0.08;
const USUAL_SECONDS = 2.2;
const LEAST_SECONDS = 1;
const MOST_SECONDS = 6;
/** Two things in the same place never touch. */
const GAP = 0.1;

export interface WantedVisual {
  /** The words it comes in on. */
  onWords: string;
  /** The words it leaves after. Left out, it stays about two seconds. */
  untilWords?: string | null;
}

/** When each visual comes and goes. They are looked for in the order given, so a word that is said twice is found in its place. */
export function timeVisuals(words: readonly TranscriptWord[], wanted: readonly WantedVisual[], length: number): { start: number; end: number }[] {
  let after = 0;
  const times = wanted.map(({ onWords, untilWords }) => {
    const said = findSaid(words, onWords, after);
    if (!said) throw new Error(`"${onWords.slice(0, 60)}" is not said${after > 0 ? ' after the visual before it' : ''}. Use words exactly as they were written down, in the order of the video.`);
    after = said.startSeconds;
    const until = untilWords ? findSaid(words, untilWords, said.startSeconds) : null;
    if (untilWords && !until) throw new Error(`"${untilWords.slice(0, 60)}" is not said after "${onWords.slice(0, 60)}".`);
    const start = Math.max(0, said.startSeconds - EARLY);
    return { start, end: Math.min(length, start + MOST_SECONDS, Math.max(start + LEAST_SECONDS, until ? until.endSeconds : start + USUAL_SECONDS)) };
  });
  times.forEach((time, i) => {
    const next = times[i + 1];
    if (next) time.end = Math.min(time.end, next.start - GAP);
    if (time.end - time.start < LEAST_SECONDS - 1e-6) throw new Error(`"${wanted[i]!.onWords.slice(0, 60)}" has less than a second before the next visual or the end. Leave one of them out.`);
  });
  return times;
}

/** A label has said what it says after this long, and then it only covers the picture. */
const LONGEST_LABEL = 2.5;
const SHORTEST_LABEL = 0.8;

/**
 * Labels share the upper part of the picture with the title, so one that would lie on a text there comes in after it. Null
 * is a label for which no time is left.
 */
export function clearOfTexts(times: readonly { start: number; end: number; label: boolean }[], texts: readonly { start: number; end: number }[]): ({ start: number; end: number } | null)[] {
  const taken = [...texts].sort((a, b) => a.start - b.start);
  let before = 0;
  return times.map(({ start, end, label }, i) => {
    let from = Math.max(start, before);
    for (const text of taken) if (text.start < from + SHORTEST_LABEL && text.end > from) from = text.end;
    const next = taken.find((text) => text.start >= from)?.start ?? Infinity;
    const later = times[i + 1]?.start ?? Infinity;
    const to = Math.min(end, next, later > from ? later : Infinity, label ? from + LONGEST_LABEL : Infinity);
    if (to - from < SHORTEST_LABEL - 1e-6) return null;
    before = to;
    return { start: from, end: to };
  });
}
