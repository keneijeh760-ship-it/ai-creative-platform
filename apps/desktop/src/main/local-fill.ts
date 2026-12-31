import { ClipEffects, RationalTime } from '@acp/contracts';
import { applyAddClip, type LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { addRational, compareRational } from './local-rational';
import { applyAddTrack, compactEffects, withLinks } from './local-timeline-ops';

const MOST_FILLED = 200;

/** The clips that a filled-in template puts on the main track, and its music. */
export interface LocalFill {
  /** Takes off what was there. */
  replace: boolean;
  clips: { assetId: string; trackKind: 'VIDEO' | 'AUDIO'; start: RationalTime; duration: RationalTime; inPoint: RationalTime; effects: ClipEffects | null }[];
}

export function parseFill(value: unknown): LocalFill {
  const invalid = (): never => {
    throw new LocalProjectError('Those settings are out of range.', 'INVALID_INPUT');
  };
  const time = (item: unknown): RationalTime => {
    const parsed = RationalTime.safeParse(item);
    return parsed.success ? parsed.data : invalid();
  };
  const { replace, clips } = (value ?? {}) as Record<string, unknown>;
  if (typeof replace !== 'boolean' || !Array.isArray(clips) || clips.length === 0 || clips.length > MOST_FILLED) return invalid();
  return {
    replace,
    clips: clips.map((item) => {
      const { assetId, trackKind, start, duration, inPoint, effects } = (item ?? {}) as Record<string, unknown>;
      if (typeof assetId !== 'string' || (trackKind !== 'VIDEO' && trackKind !== 'AUDIO')) return invalid();
      const look = effects === null ? null : ClipEffects.safeParse(effects);
      if (look && !look.success) return invalid();
      return { assetId, trackKind, start: time(start), duration: time(duration), inPoint: time(inPoint), effects: look ? compactEffects(look.data) : null };
    }),
  };
}

/** Puts on ordinary clips, so everything about them can be changed afterwards. Music gets a track that is free at that time. */
export function applyFill(current: LocalProjectContent, { replace, clips }: LocalFill, createId: () => string): LocalProjectContent {
  let content = current;
  if (replace) {
    if (current.composition.tracks.some((track) => track.locked && track.clips.length > 0))
      throw new LocalProjectError('A track is locked. Unlock it, or put the template after what is there.', 'INVALID_INPUT');
    content = withLinks(current, current.composition.tracks.map((track) => ({ ...track, clips: [] })), []);
  }
  for (const { effects, ...clip } of clips) {
    const wanted = { ...clip, ...(effects ? { effects } : {}) };
    if (clip.trackKind === 'VIDEO') {
      content = applyAddClip(content, { ...wanted, trackRole: 'PRIMARY_VIDEO' }, createId).content;
      continue;
    }
    const end = addRational(clip.start, clip.duration);
    const free = content.composition.tracks.find(
      (track) =>
        track.role === 'MUSIC' &&
        !track.locked &&
        track.clips.every((other) => compareRational(other.start, end) >= 0 || compareRational(addRational(other.start, other.duration), clip.start) <= 0),
    );
    const added = free ? { content, trackId: free.id } : applyAddTrack(content, { kind: 'AUDIO', role: 'MUSIC', name: 'Music' }, createId);
    content = applyAddClip(added.content, { ...wanted, trackId: added.trackId }, createId).content;
  }
  return content;
}
