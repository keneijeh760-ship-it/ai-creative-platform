import { clipSpeed, type ClipView, type LocalCut, type RationalTime, rationalToSeconds } from '@acp/contracts';
import type { LocalLinkGroup, LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { ZERO, addRational, compareRational, subtractRational, toSourceTime } from './local-rational';
import { compactEffects, sourceEndOf, splitEffects, splitTimed, withLinks, withMarkers, withTitles } from './local-timeline-ops';

/** A stretch of the timeline that stays, and how much earlier it plays afterwards. */
interface Kept {
  start: RationalTime;
  /** Null for the rest of the timeline. */
  end: RationalTime | null;
  shift: RationalTime;
}

const endOf = (clip: ClipView) => addRational(clip.start, clip.duration);
const later = (a: RationalTime, b: RationalTime) => (compareRational(a, b) >= 0 ? a : b);
const earlier = (a: RationalTime, b: RationalTime) => (compareRational(a, b) <= 0 ? a : b);

function keptParts(spans: Extract<LocalCut, { type: 'RemoveTimes' }>['spans']): Kept[] {
  const kept: Kept[] = [];
  let from = ZERO;
  let shift = ZERO;
  for (const { start, end } of [...spans].sort((a, b) => compareRational(a.start, b.start))) {
    if (compareRational(start, from) < 0 || compareRational(end, start) <= 0) throw new LocalProjectError('That edit is not possible.', 'INVALID_INPUT');
    if (compareRational(start, from) > 0) kept.push({ start: from, end: start, shift });
    shift = addRational(shift, subtractRational(end, start));
    from = end;
  }
  return [...kept, { start: from, end: null, shift }];
}

/** Where a moment of the timeline is afterwards. A moment that was taken out is at the cut. */
function mapTime(kept: readonly Kept[], at: RationalTime): RationalTime {
  for (const part of kept) {
    if (compareRational(at, part.start) < 0) return subtractRational(part.start, part.shift);
    if (!part.end || compareRational(at, part.end) <= 0) return subtractRational(at, part.shift);
  }
  return at;
}

/**
 * Takes stretches of time out of the whole timeline. Clips on the tracks of the speech, and clips linked to others, lose
 * exactly those parts. Everything else, such as music, pictures on top and text, stays in one piece and ends earlier.
 */
export function applyRemoveTimes(content: LocalProjectContent, cut: Extract<LocalCut, { type: 'RemoveTimes' }>, createId: () => string): LocalProjectContent {
  const kept = keptParts(cut.spans);
  const first = cut.spans.map((span) => span.start).reduce(earlier);
  const { tracks, frameRate, titles, markers } = content.composition;
  if (tracks.some((track) => track.locked && track.clips.some((clip) => compareRational(endOf(clip), first) > 0)))
    throw new LocalProjectError('A track is locked, so the rest cannot move with it. Unlock it first.', 'INVALID_INPUT');
  const sliver = { numerator: frameRate.denominator, denominator: frameRate.numerator * 2 };
  const chosen = new Set(cut.clipIds);
  const speech = new Set(tracks.filter((track) => track.clips.some((clip) => chosen.has(clip.id))).map((track) => track.id));
  if (speech.size === 0) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  const linked = new Set(content.linkGroups.flatMap((group) => group.clipIds));
  /** The pieces of each clip, by the kept part they are in. */
  const pieces = new Map<string, Map<Kept, string>>();

  const cutClip = (clip: ClipView): ClipView[] => {
    const end = endOf(clip);
    const speed = clipSpeed(clip);
    const mine = new Map<Kept, string>();
    pieces.set(clip.id, mine);
    let from = clip.start;
    let effects = clip.effects;
    return kept.flatMap((part): ClipView[] => {
      const a = later(clip.start, part.start);
      const b = part.end ? earlier(end, part.end) : end;
      if (compareRational(subtractRational(b, a), sliver) < 0) return [];
      if (compareRational(a, from) > 0) effects = splitEffects(effects, subtractRational(a, from)).right;
      const duration = subtractRational(b, a);
      const whole = compareRational(b, end) === 0;
      const halves = whole ? { left: effects, right: null } : splitEffects(effects, duration);
      effects = halves.right;
      from = b;
      const inPoint = addRational(clip.inPoint, toSourceTime(subtractRational(a, clip.start), speed));
      const id = mine.size === 0 ? clip.id : createId();
      mine.set(part, id);
      return [{ ...clip, id, start: subtractRational(a, part.shift), duration, inPoint, outPoint: whole ? clip.outPoint : sourceEndOf(inPoint, duration, speed), effects: halves.left }];
    });
  };

  const shorten = (clip: ClipView): ClipView[] => {
    const start = mapTime(kept, clip.start);
    const duration = subtractRational(mapTime(kept, endOf(clip)), start);
    if (compareRational(duration, sliver) < 0) return [];
    if (compareRational(duration, clip.duration) === 0) return [{ ...clip, start }];
    const effects = splitTimed(clip.effects, duration).left;
    return [{ ...clip, start, duration, outPoint: clip.outPoint && sourceEndOf(clip.inPoint, duration, clipSpeed(clip)), effects: effects && compactEffects(effects) }];
  };

  const next = tracks.map((track) => ({
    ...track,
    clips: [...track.clips]
      .sort((a, b) => compareRational(a.start, b.start) || a.sortIndex - b.sortIndex)
      .flatMap((clip) => (track.locked ? [clip] : speech.has(track.id) || linked.has(clip.id) ? cutClip(clip) : shorten(clip)))
      .map((clip, sortIndex) => ({ ...clip, sortIndex })),
  }));

  // Clips that belong together still do, on each side of every cut.
  const linkGroups = content.linkGroups.flatMap((group): LocalLinkGroup[] => {
    if (group.clipIds.some((id) => !pieces.has(id))) return [group];
    let used = false;
    return kept.flatMap((part) => {
      const clipIds = group.clipIds.flatMap((id) => pieces.get(id)!.get(part) ?? []);
      if (clipIds.length < 2) return [];
      const id = used ? createId() : group.id;
      used = true;
      return [{ id, clipIds }];
    });
  });

  let result = withLinks(content, next, linkGroups);
  const moved = (seconds: number) => rationalToSeconds(mapTime(kept, { numerator: Math.round(seconds * 30_000), denominator: 30_000 }));
  if (titles) {
    result = withTitles(
      result,
      titles.flatMap((title) => {
        const start = moved(title.startSeconds);
        const seconds = moved(title.startSeconds + title.durationSeconds) - start;
        const same = Math.abs(seconds - title.durationSeconds) < 1e-3;
        return seconds < 0.1 && !same ? [] : [{ ...title, startSeconds: start, durationSeconds: same ? title.durationSeconds : seconds }];
      }),
    );
  }
  return markers ? withMarkers(result, markers.map((marker) => ({ ...marker, atSeconds: moved(marker.atSeconds) }))) : result;
}
