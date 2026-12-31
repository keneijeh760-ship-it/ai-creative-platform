/** Pure logic for editing a video by its words. Used in the window and in the main process. */

/** The parts of the stored timeline that matter here. This package does not depend on the contracts. */
interface Time {
  numerator: number;
  denominator: number;
}
interface SpeechClip {
  id: string;
  assetId: string;
  start: Time;
  duration: Time;
  inPoint: Time;
  effects: { speed?: number; audio?: { gainDb?: number }; retimed?: { backwards?: boolean } } | null;
}
interface SpeechTrack<Clip> {
  name: string;
  kind: string;
  role?: string | null;
  muted: boolean;
  sortIndex: number;
  clips: Clip[];
}
const seconds = (time: Time) => time.numerator / time.denominator;
const clipSpeed = (clip: SpeechClip) => clip.effects?.speed ?? 1;

export interface HeardWord {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

/** A word where it is heard on the timeline. */
export interface TimelineWord {
  /** Stays the same while the clip and the file do. */
  key: string;
  text: string;
  start: number;
  end: number;
  /** The word in the list of its file. */
  assetId: string;
  index: number;
  clipId: string;
  clipStart: number;
  clipEnd: number;
  /** It lasts far too long for its letters, so something that was not written down can be in it. */
  unsure?: true;
}

/** Seconds for each letter. Of the words in clear test speech one in 26 is slower, of those in mumbled speech one in 9. */
const SLOW = 0.2;
const isUnsure = ({ text, startSeconds, endSeconds }: HeardWord) => (endSeconds - startSeconds) / (text.length + 1) > SLOW;

/** Gain at which the sound of a picture was moved to a clip of its own. */
const SILENCED_DB = -40;
const isVoiceover = (name: string) => /^voiceover\b/i.test(name);

/** The clips whose speech is heard. Music and sound effects are not listened to. */
export function spokenClips<Clip extends SpeechClip>(composition: { tracks: readonly SpeechTrack<Clip>[] }, assets: readonly { id: string; kind: string; fileName: string }[]) {
  const files = new Map(assets.map((asset) => [asset.id, asset]));
  return [...composition.tracks]
    .sort((a, b) => a.sortIndex - b.sortIndex)
    .filter((track) => !track.muted)
    .flatMap((track) =>
      track.clips.flatMap((clip) => {
        const file = files.get(clip.assetId);
        const voice = track.kind === 'VIDEO' ? file?.kind === 'VIDEO' : track.role === 'PRIMARY_AUDIO' || isVoiceover(track.name) || isVoiceover(file?.fileName ?? '') || file?.kind === 'VIDEO';
        return file && voice && clipSpeed(clip) > 0 && !clip.effects?.retimed?.backwards && (clip.effects?.audio?.gainDb ?? 0) > SILENCED_DB ? [{ clip, track }] : [];
      }),
    );
}

/** Every word that is heard, in timeline order. Words of a file that was not listened to yet are missing. */
export function placeWords(
  composition: { tracks: readonly SpeechTrack<SpeechClip>[] },
  assets: readonly { id: string; kind: string; fileName: string }[],
  heard: ReadonlyMap<string, readonly HeardWord[]>,
): TimelineWord[] {
  const placed: TimelineWord[] = [];
  /** A picture and its own linked sound say the same thing at the same time. */
  const said = new Set<string>();
  for (const { clip } of spokenClips(composition, assets)) {
    const speed = clipSpeed(clip);
    const from = seconds(clip.inPoint);
    const clipStart = seconds(clip.start);
    const clipEnd = clipStart + seconds(clip.duration);
    const to = from + (clipEnd - clipStart) * speed;
    (heard.get(clip.assetId) ?? []).forEach((word, i) => {
      const middle = (word.startSeconds + word.endSeconds) / 2;
      if (middle < from || middle >= to) return;
      const start = Math.max(clipStart, clipStart + (word.startSeconds - from) / speed);
      const same = `${clip.assetId}:${i}:${Math.round(start * 20)}`;
      if (said.has(same)) return;
      said.add(same);
      placed.push({ key: `${clip.id}:${i}`, text: word.text, assetId: clip.assetId, index: i, start, end: Math.min(clipEnd, clipStart + (word.endSeconds - from) / speed), clipId: clip.id, clipStart, clipEnd, ...(isUnsure(word) ? { unsure: true } : {}) });
    });
  }
  return placed.sort((a, b) => a.start - b.start || a.end - b.end);
}

export interface Span {
  start: number;
  end: number;
}

/** Quiet that stays between the words around a cut. Rounding to frames adds up to two frames, so it ends below 0.2 s. */
const AIR = 0.12;
/** A longer quiet part before the first or after the last word of a clip is a shot of its own and stays. */
const EDGE = 1;

/** The part of the timeline between two moments, less some air, on whole frames and always inside the two moments. */
function between(from: number, to: number, before: number, after: number, fps: number): Span | null {
  const right = Math.min(after, AIR / 2);
  const left = Math.min(before, AIR - right);
  const start = Math.ceil((from + left) * fps - 1e-6);
  const end = Math.floor((to - Math.min(after, AIR - left)) * fps + 1e-6);
  return end > start ? { start: start / fps, end: end / fps } : null;
}

/** What to take out of the timeline so that these words are gone. No part of any other word is touched. */
export function cutsForWords(words: readonly TimelineWord[], chosen: ReadonlySet<string>, fps: number): Span[] {
  const kept = words.filter((word) => !chosen.has(word.key));
  const spans: Span[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!chosen.has(words[i]!.key)) continue;
    const first = words[i]!;
    let last = first;
    while (i + 1 < words.length && chosen.has(words[i + 1]!.key) && words[i + 1]!.clipId === first.clipId) last = words[++i]!;
    const end = Math.max(last.end, first.end);
    const middle = (first.start + end) / 2;
    // Someone else can be speaking at the same time.
    const lower = kept.filter((word) => word.start < middle).reduce((most, word) => Math.max(most, word.end), -1);
    const upper = kept.filter((word) => word.start >= middle).reduce((least, word) => Math.min(least, word.start), Infinity);
    const { clipStart, clipEnd } = first;
    const from = lower > clipStart ? lower : first.start - clipStart <= EDGE ? clipStart : first.start;
    const to = upper < clipEnd ? upper : clipEnd - end <= EDGE ? clipEnd : end;
    const span = between(from, to, lower > clipStart ? Math.max(0, first.start - from) : 0, upper < clipEnd ? Math.max(0, to - end) : 0, fps);
    if (span) spans.push(span);
  }
  return joinSpans(spans);
}

/** Cuts at or next to a word whose time is not certain, as moments after the cut. Someone has to listen to these. */
export function cutsToCheck(spans: readonly Span[], words: readonly TimelineWord[]): number[] {
  let gone = 0;
  return spans.flatMap(({ start, end }) => {
    const at = start - gone;
    gone += end - start;
    return words.some((word) => word.unsure && word.start < end + AIR && word.end > start - AIR) ? [at] : [];
  });
}

export function joinSpans(spans: readonly Span[]): Span[] {
  const joined: Span[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start)) {
    const last = joined.at(-1);
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else joined.push({ ...span });
  }
  return joined;
}

export interface Pause extends Span {
  key: string;
  /** The word before it. */
  after: string;
}

/** Quiet parts between two words of one clip. */
export function findPauses(words: readonly TimelineWord[], shortest = 0.8): Pause[] {
  const pauses: Pause[] = [];
  let before: TimelineWord | undefined;
  for (const word of words) {
    if (before && before.clipId === word.clipId && word.start - before.end >= shortest) pauses.push({ key: `pause:${before.key}`, after: before.key, start: before.end, end: word.start });
    if (!before || word.end > before.end || word.clipId !== before.clipId) before = word;
  }
  return pauses;
}

export const cutsForPauses = (pauses: readonly Span[], fps: number): Span[] => pauses.flatMap(({ start, end }) => between(start, end, AIR, AIR, fps) ?? []);

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}'’]+/gu, '').replace(/’/g, "'");

/** Sounds of thinking, such as "um", "uh", "er" and "hmm". */
export const isFiller = (text: string) => /^(u+[hm]+|e+r+m*|h+m+|m{2,})$/.test(plain(text));

const LONGEST_REPEAT = 5;
/** Said twice on purpose at least as often as by mistake. */
const MEANT = new Set(['very', 'really', 'so', 'no', 'yes', 'yeah', 'bye', 'ha', 'had', 'that', 'much', 'many', 'more', 'wait', 'go', 'blah', 'okay', 'ok', 'never', 'far', 'long', 'way', 'please', 'hey', 'right', 'now', 'again', 'muy', 'très', 'sehr', 'sí', 'si', 'non', 'nein', 'não', 'oui', 'ja']);

/** Words said again right away, such as "I want to I want to go". Each entry holds the first try, which is the one to take out. */
export function findRepeats(words: readonly TimelineWord[]): string[][] {
  const found: string[][] = [];
  for (let i = 0; i < words.length; ) {
    let size = 0;
    for (let n = Math.min(LONGEST_REPEAT, Math.floor((words.length - i) / 2)); n >= 1 && size === 0; n--) {
      const pair = words.slice(i, i + 2 * n);
      const texts = pair.map((word) => plain(word.text));
      const same = texts.slice(0, n).every((text, k) => text !== '' && text === texts[n + k]);
      const running = pair.every((word, k) => word.clipId === pair[0]!.clipId && (k === 0 || word.start - pair[k - 1]!.end < 1.5));
      const ends = pair.slice(0, n).some((word) => /[.!?]["')]?$/.test(word.text));
      if (same && running && !ends && !(n === 1 && (MEANT.has(texts[0]!) || /^\p{N}+$/u.test(texts[0]!)))) size = n;
    }
    if (size > 0) found.push(words.slice(i, i + size).map((word) => word.key));
    i += size || 1;
  }
  return found;
}

/** The edit that takes these parts out, or null when there is nothing to do. The words name the clips that are really cut. */
export function cutAction(spans: readonly Span[], words: readonly TimelineWord[], fps: number): { type: 'RemoveTimes'; clipIds: string[]; spans: { start: Time; end: Time }[] } | null {
  if (spans.length === 0) return null;
  const frame = (at: number) => ({ numerator: Math.round(at * fps * 1000), denominator: Math.round(fps * 1000) });
  const clipIds = [...new Set(words.filter((word) => spans.some((span) => span.start < word.clipEnd && span.end > word.clipStart)).map((word) => word.clipId))];
  return clipIds.length === 0 ? null : { type: 'RemoveTimes', clipIds, spans: joinSpans(spans).map(({ start, end }) => ({ start: frame(start), end: frame(end) })) };
}

/** Where all of these words are said one after another. The last one may be only the start of a word, as while typing. */
export function searchWords<Word extends { text: string }>(words: readonly Word[], query: string): { from: number; to: number }[] {
  const fold = (text: string) => plain(text.normalize('NFD').replace(/\p{M}/gu, ''));
  const wanted = query.split(/\s+/).map(fold).filter(Boolean);
  if (wanted.length === 0) return [];
  const said = words.map((word) => fold(word.text));
  return said.flatMap((_, i) => (wanted.every((part, k) => (k === wanted.length - 1 ? said[i + k]?.startsWith(part) : said[i + k] === part)) ? [{ from: i, to: i + wanted.length - 1 }] : []));
}
