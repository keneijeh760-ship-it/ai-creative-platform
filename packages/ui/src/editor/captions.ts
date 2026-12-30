import type { CaptionCue, ClipView, CompositionView, TextMark, TrackView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import type { LocalMediaAsset } from '../platform';
import { sliceWords, wordsOf } from '../../../media-local/src/frame-layout';
import { clipStart } from './composition';
import { joinMarks, moveMarks } from './wordMarks';

/** Pure caption logic. Cue times are stored from the start of their clip; the panel and the SRT file use timeline times. */

export const MAX_CAPTION_CHARACTERS = 200;
/** Shorter than this cannot be read. Also keeps the end of a caption after its start. */
export const MIN_CAPTION_SECONDS = 0.1;

export const CAPTION_STYLES = [
  { id: 'hormozi_pop', label: 'Big and bold' },
  { id: 'clean_lower', label: 'Small and plain' },
] as const;

export interface TimelineCaption {
  clipId: string;
  /** Place in the clip's own list of cues. */
  index: number;
  text: string;
  marks?: TextMark[];
  start: number;
  end: number;
  locked: boolean;
  /** The next caption belongs to the same clip, so the two can be joined. */
  joinsNext: boolean;
}

/** Every caption in timeline order. Text that a trim left outside its clip is not on the timeline. */
export function listCaptions(composition: Pick<CompositionView, 'tracks'>, tracks: 'all' | 'shown' = 'all'): TimelineCaption[] {
  return composition.tracks
    .filter((track) => track.kind === 'VIDEO' && (tracks === 'all' || !track.muted))
    .flatMap((track) =>
      track.clips.flatMap((clip) => {
        const offset = clipStart(clip);
        const length = rationalToSeconds(clip.duration);
        const cues = clip.effects?.captions?.cues ?? [];
        return cues.flatMap((cue, index) => {
          if (cue.startSeconds >= length) return [];
          const next = cues[index + 1];
          return [
            {
              clipId: clip.id,
              index,
              text: cue.text,
              ...(cue.marks ? { marks: cue.marks } : {}),
              start: offset + cue.startSeconds,
              end: offset + Math.min(length, cue.endSeconds),
              locked: track.locked,
              joinsNext:
                next !== undefined && next.startSeconds < length && cue.text.length + 1 + next.text.length <= MAX_CAPTION_CHARACTERS,
            },
          ];
        });
      }),
    )
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

function srtTime(milliseconds: number): string {
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  const seconds = Math.floor(milliseconds / 1000);
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)},${pad(milliseconds % 1000, 3)}`;
}

/** A SubRip file. Players read an empty line as the end of a caption and an arrow as its times, so neither may be in the text. */
export function toSrt(captions: readonly Pick<TimelineCaption, 'start' | 'end' | 'text'>[]): string {
  return captions
    .map(({ start, end, text }) => ({
      from: Math.round(start * 1000),
      to: Math.round(end * 1000),
      lines: text
        .replace(/-->/g, '->')
        .split(/\r\n|\r|\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    }))
    .filter(({ from, to, lines }) => to > from && lines.length > 0)
    .map(({ from, to, lines }, i) => `${i + 1}\r\n${srtTime(from)} --> ${srtTime(to)}\r\n${lines.join('\r\n')}\r\n`)
    .join('\r\n');
}

const SRT_TIMES = /(?:(\d+):)?(\d+):(\d+)[,.](\d{1,3})\s*-->\s*(?:(\d+):)?(\d+):(\d+)[,.](\d{1,3})/;

/** Reads SubRip and simple WebVTT. Formatting tags are dropped. */
export function fromSrt(file: string): Pick<TimelineCaption, 'start' | 'end' | 'text'>[] {
  const seconds = (parts: (string | undefined)[]) => Number(parts[0] ?? 0) * 3600 + Number(parts[1]) * 60 + Number(parts[2]) + Number(parts[3]!.padEnd(3, '0')) / 1000;
  return file
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .flatMap((block) => {
      const lines = block.split('\n');
      const at = lines.findIndex((line) => SRT_TIMES.test(line));
      if (at < 0) return [];
      const times = SRT_TIMES.exec(lines[at]!)!.slice(1);
      const text = lines
        .slice(at + 1)
        .map((line) => line.replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, MAX_CAPTION_CHARACTERS);
      const [start, end] = [seconds(times.slice(0, 4)), seconds(times.slice(4))];
      return text && end - start >= MIN_CAPTION_SECONDS ? [{ start, end, text }] : [];
    });
}

/** Puts captions with timeline times on the lowest picture track. A caption goes to the clip that shows most of it. */
export function placeCaptions(
  captions: readonly Pick<TimelineCaption, 'start' | 'end' | 'text'>[],
  composition: Pick<CompositionView, 'tracks'>,
): { clipId: string; cues: CaptionCue[] }[] {
  const track = composition.tracks.filter((item) => item.kind === 'VIDEO' && !item.locked && item.clips.length > 0).sort((a, b) => a.sortIndex - b.sortIndex)[0];
  const spans = (track?.clips ?? []).map((clip) => ({ clipId: clip.id, start: clipStart(clip), length: rationalToSeconds(clip.duration), cues: [] as CaptionCue[] }));
  for (const { start, end, text } of captions) {
    const shares = spans.map((span) => Math.min(end, span.start + span.length) - Math.max(start, span.start));
    const best = shares.indexOf(Math.max(...shares));
    if (best < 0 || shares[best]! < MIN_CAPTION_SECONDS) continue;
    const span = spans[best]!;
    span.cues.push({ startSeconds: Math.max(0, start - span.start), endSeconds: Math.min(span.length, end - span.start), text });
  }
  return spans.filter((span) => span.cues.length > 0).map(({ clipId, cues }) => ({ clipId, cues: cues.sort((a, b) => a.startSeconds - b.startSeconds) }));
}

/** The clip that captions for a selected clip go to: itself, or the picture that a selected sound clip is linked with. */
export function captionTarget(
  selected: { clip: ClipView; track: TrackView } | undefined,
  composition: Pick<CompositionView, 'tracks'>,
  groups: { clipIds: string[] }[],
  assets: Pick<LocalMediaAsset, 'id' | 'kind'>[],
): string | null {
  if (!selected) return null;
  const ids = groups.find((group) => group.clipIds.includes(selected.clip.id))?.clipIds ?? [];
  const pool = [
    selected,
    ...composition.tracks.flatMap((track) => track.clips.filter((clip) => ids.includes(clip.id)).map((clip) => ({ clip, track }))),
  ];
  const isVideo = (clip: ClipView) => assets.some((asset) => asset.id === clip.assetId && asset.kind === 'VIDEO');
  return pool.find(({ clip, track }) => track.kind === 'VIDEO' && isVideo(clip))?.clip.id ?? null;
}

const replace = (cues: readonly CaptionCue[], index: number, count: number, ...next: CaptionCue[]) => [
  ...cues.slice(0, index),
  ...next,
  ...cues.slice(index + count),
];

/** Null when there is nothing to change. */
export type CueChange = CaptionCue[] | null;

export function setCueText(cues: readonly CaptionCue[], index: number, text: string): CueChange {
  const cue = cues[index];
  const next = text.trim().slice(0, MAX_CAPTION_CHARACTERS);
  if (!cue || !next || next === cue.text) return null;
  const { wordStarts, marks, ...rest } = cue;
  const kept = moveMarks(cue.text, next, marks);
  // With as many words as before it is a correction, and the times still fit.
  const times = wordStarts?.length === wordsOf(next).length ? { wordStarts } : {};
  return replace(cues, index, 1, { ...rest, text: next, ...times, ...(kept ? { marks: kept } : {}) });
}

export function setCueMarks(cues: readonly CaptionCue[], index: number, marks: TextMark[] | undefined): CueChange {
  const cue = cues[index];
  if (!cue) return null;
  const { marks: _marks, ...rest } = cue;
  return replace(cues, index, 1, { ...rest, ...(marks ? { marks } : {}) });
}

export function removeCue(cues: readonly CaptionCue[], index: number): CueChange {
  return cues[index] ? replace(cues, index, 1) : null;
}

const hasTimes = (cue: CaptionCue) => cue.wordStarts?.length === wordsOf(cue.text).length;

export function joinCues(cues: readonly CaptionCue[], index: number): CueChange {
  const [cue, next] = [cues[index], cues[index + 1]];
  if (!cue || !next) return null;
  const text = `${cue.text} ${next.text}`;
  return text.length > MAX_CAPTION_CHARACTERS
    ? null
    : replace(cues, index, 2, {
        text,
        startSeconds: cue.startSeconds,
        endSeconds: Math.max(cue.endSeconds, next.endSeconds),
        ...(hasTimes(cue) && hasTimes(next) ? { wordStarts: [...cue.wordStarts!, ...next.wordStarts!] } : {}),
        ...joinMarks(wordsOf(cue.text).length, cue.marks, next.marks),
      });
}

/** Splits at the text cursor, or at the space nearest the middle. The time comes from the words, or from the length of the text. */
export function splitCue(cues: readonly CaptionCue[], index: number, cursor: number | null = null): CueChange {
  const cue = cues[index];
  if (!cue || cue.endSeconds - cue.startSeconds < 2 * MIN_CAPTION_SECONDS) return null;
  const halves = (at: number) => [cue.text.slice(0, at).trim(), cue.text.slice(at).trim()] as const;
  let [left, right] = halves(cursor ?? 0);
  if (!left || !right) {
    const middle = cue.text.length / 2;
    const spaces = [...cue.text.matchAll(/\s+/g)].map((match) => match.index);
    if (spaces.length === 0) return null;
    [left, right] = halves(spaces.reduce((best, at) => (Math.abs(at - middle) < Math.abs(best - middle) ? at : best)));
  }
  const first = wordsOf(left).length;
  const count = wordsOf(cue.text).length;
  // A cut inside a word makes two words of it, which have no times of their own.
  const between = first + wordsOf(right).length === count;
  const share = ((cue.endSeconds - cue.startSeconds) * left.length) / (left.length + right.length);
  const wanted = between && hasTimes(cue) ? cue.wordStarts![first]! : cue.startSeconds + share;
  const at = Math.min(cue.endSeconds - MIN_CAPTION_SECONDS, Math.max(cue.startSeconds + MIN_CAPTION_SECONDS, wanted));
  const { startSeconds, endSeconds } = cue;
  const [one, two] = between ? [sliceWords(cue, 0, first), sliceWords(cue, first, count)] : [{}, {}];
  return replace(cues, index, 1, { ...one, startSeconds, endSeconds: at, text: left } as CaptionCue, { ...two, startSeconds: at, endSeconds, text: right } as CaptionCue);
}

/**
 * Moves one edge of a caption. Captions made from speech touch each other, so a neighbour in the way gives up some
 * of its time instead of blocking the change.
 */
export function moveCueEdge(
  cues: readonly CaptionCue[],
  index: number,
  edge: 'start' | 'end',
  seconds: number,
  clipLength: number,
): CaptionCue[] | string {
  const cue = cues[index];
  if (!cue) return 'This caption is no longer there.';
  const shortest = MIN_CAPTION_SECONDS - 1e-6;
  if (edge === 'start') {
    if (seconds < -1e-6) return 'The clip starts later than that.';
    if (Math.min(cue.endSeconds, clipLength) - seconds < shortest) return 'A caption must start before it ends.';
    const before = cues[index - 1];
    if (before && seconds - before.startSeconds < shortest) return 'The caption before this one is in the way.';
    const moved = replace(cues, index, 1, { ...cue, startSeconds: Math.max(0, seconds) });
    return before && before.endSeconds > seconds ? replace(moved, index - 1, 1, { ...before, endSeconds: seconds }) : moved;
  }
  if (seconds > clipLength + 1e-6) return 'The clip ends before that.';
  if (seconds - cue.startSeconds < shortest) return 'A caption must end after it starts.';
  const after = cues[index + 1];
  if (after && after.endSeconds - seconds < shortest) return 'The next caption is in the way.';
  const moved = replace(cues, index, 1, { ...cue, endSeconds: seconds });
  return after && after.startSeconds < seconds ? replace(moved, index + 1, 1, { ...after, startSeconds: seconds }) : moved;
}
