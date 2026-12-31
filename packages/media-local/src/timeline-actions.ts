import { SOUND_EFFECTS, soundEffect } from './sound-effects';
import { FILTERS, MOTIONS, TRANSITIONS, VIDEO_EFFECTS } from './visual-effects';
import type {
  EffectsPatch,
  LocalEditAction,
  PictureLayout,
  LocalTrackRole,
  ProjectMediaMap,
  TimelineAction,
  TimelineClip,
  TimelineSummary,
  TimelineTrack,
} from './types';

/** Same limit as EditProposalPayload in @acp/contracts. */
export const MAX_TIMELINE_ACTIONS = 40;
const EPSILON = 0.002;

type MapAsset = ProjectMediaMap['assets'][number];

/** A request that cannot be turned into an edit. The message is written for the user. */
export class EditRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditRequestError';
  }
}

export function clipEnd(clip: Pick<TimelineClip, 'startSeconds' | 'durationSeconds'>): number {
  return clip.startSeconds + clip.durationSeconds;
}

export function trackEnd(track: TimelineTrack): number {
  return track.clips.reduce((max, clip) => Math.max(max, clipEnd(clip)), 0);
}

export function isMediaAction(action: LocalEditAction): action is Exclude<LocalEditAction, TimelineAction> {
  return action.type === 'KeepSegment' || action.type === 'InsertBroll' || action.type === 'OrderClips';
}

/** Where the clips and the text end. */
export function timelineEnd(timeline: TimelineSummary): number {
  return timeline.tracks.reduce((end, track) => Math.max(end, trackEnd(track)), 0);
}

const known = (items: readonly { id: string }[], id: string) => items.some((item) => item.id === id);
const names = (items: readonly { id: string }[]) => items.map((item) => item.id).join(', ');

function layoutProblem({ x, y, scale }: PictureLayout): string | null {
  return x < -1 || x > 2 || y < -1 || y > 2 || scale < 0.02 || scale > 4 ? 'the place must be 0 to 1 and the size 0.02 to 4.' : null;
}

/** Why a change of the look is not possible, or null. A saved project may hold names from a newer version; an edit may not. */
function patchProblem({ look, transitionIn, motion, videoEffects, layout, fadeInSeconds, fadeOutSeconds }: EffectsPatch): string | null {
  if (look?.id !== undefined && !known(FILTERS, look.id)) return `there is no filter "${look.id}". Filters: ${names(FILTERS)}.`;
  if (look?.strength !== undefined && !(look.strength >= 0 && look.strength <= 1)) return 'the strength must be 0 to 1.';
  if (transitionIn && !known(TRANSITIONS, transitionIn.id)) return `there is no transition "${transitionIn.id}". Transitions: ${names(TRANSITIONS)}.`;
  if (transitionIn && !(transitionIn.seconds >= 0.05 && transitionIn.seconds <= 5)) return 'a transition takes 0.05 to 5 seconds.';
  if (motion && !known(MOTIONS, motion)) return `there is no movement "${motion}". Movements: ${names(MOTIONS)}.`;
  const effect = videoEffects?.find((item) => !known(VIDEO_EFFECTS, item.id));
  if (effect) return `there is no effect "${effect.id}". Effects: ${names(VIDEO_EFFECTS)}.`;
  if (videoEffects?.some(({ amount }) => !(amount >= 0 && amount <= 1))) return 'the amount must be 0 to 1.';
  if ([fadeInSeconds, fadeOutSeconds].some((value) => value != null && !(value > 0 && value <= 10))) return 'a fade takes up to 10 seconds.';
  return layout ? layoutProblem(layout) : null;
}

/** Source length in the millisecond precision the project store checks against. Null for stills and unknown lengths. */
export function assetLength(asset: MapAsset | undefined): number | null {
  const seconds = asset?.durationSeconds ?? asset?.index?.durationSeconds ?? null;
  return asset?.kind !== 'IMAGE' && seconds != null && seconds > 0 ? Math.round(seconds * 1000) / 1000 : null;
}

/** The track the store picks for new clips: the first with this role, in composition order. */
export function trackForRole(timeline: TimelineSummary, role: LocalTrackRole): TimelineTrack | undefined {
  return timeline.tracks.find((track) => track.role === role);
}

export function findTimelineClip(
  timeline: TimelineSummary,
  clipId: string,
): { track: TimelineTrack; clip: TimelineClip } | null {
  for (const track of timeline.tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

/**
 * Checks a plan by running it on a copy of the timeline. Rejects unknown ids, locked tracks, times outside the source and
 * new or moved clips that would cover others on their track. The project store validates again when the edit is applied.
 */
export function validateTimelineActions(
  actions: TimelineAction[],
  timeline: TimelineSummary,
  assets: MapAsset[],
): void {
  if (actions.length === 0) throw new EditRequestError('The plan contains no edits.');
  if (actions.length > MAX_TIMELINE_ACTIONS)
    throw new EditRequestError(`The plan has ${actions.length} steps; the limit is ${MAX_TIMELINE_ACTIONS}.`);
  const draft: TimelineSummary = {
    ...timeline,
    tracks: timeline.tracks.map((track) => ({ ...track, clips: track.clips.map((clip) => ({ ...clip })) })),
    texts: [...(timeline.texts ?? [])],
  };
  let created = 0;
  const newId = () => `new-${++created}`;
  actions.forEach((action, index) => {
    const fail = (reason: string): never => {
      throw new EditRequestError(`Step ${index + 1} (${action.type}): ${reason}`);
    };
    const need = (clipId: string) => {
      const found = findTimelineClip(draft, clipId) ?? fail(`clip ${clipId} is not on the timeline.`);
      if (found.track.locked) fail(`track ${found.track.name} is locked.`);
      return found;
    };
    const needTrack = (trackId: string) => {
      const track =
        draft.tracks.find((item) => item.id === trackId) ?? fail(`track ${trackId} does not exist.`);
      if (track.locked) fail(`track ${track.name} is locked.`);
      return track;
    };
    const noOverlap = (track: TimelineTrack, clip: TimelineClip) => {
      const other = track.clips.find(
        (item) =>
          item.id !== clip.id &&
          item.startSeconds < clipEnd(clip) - EPSILON &&
          clip.startSeconds < clipEnd(item) - EPSILON,
      );
      if (other) fail(`it would cover "${other.label ?? other.id}" on ${track.name}.`);
    };
    const withinSource = (assetId: string, from: number, to: number) => {
      const length = assetLength(assets.find((asset) => asset.id === assetId));
      if (from < 0 || !(to > from)) fail('the source range is empty or negative.');
      if (length !== null && to > length + EPSILON) fail(`the source is only ${length.toFixed(2)} s long.`);
    };

    switch (action.type) {
      case 'AddClip':
      case 'InsertClipSegment': {
        const asset =
          assets.find((item) => item.id === action.assetId) ??
          fail(`media ${action.assetId} is not in this project.`);
        const target = action.trackRole
          ? trackForRole(draft, action.trackRole)
          : draft.tracks.find((track) => track.kind === action.trackKind);
        const track = needTrack((target ?? fail('the project has no track for it.')).id);
        if (track.kind !== action.trackKind || (asset.kind === 'AUDIO') !== (track.kind === 'AUDIO'))
          fail(`${asset.fileName} does not fit on ${track.name}.`);
        if (action.startSeconds < 0) fail('it starts before the timeline.');
        const inPointSeconds = action.type === 'InsertClipSegment' ? action.inSeconds : 0;
        const durationSeconds =
          action.type === 'InsertClipSegment'
            ? action.outSeconds - action.inSeconds
            : (action.durationSeconds ?? assetLength(asset) ?? 3);
        withinSource(asset.id, inPointSeconds, inPointSeconds + durationSeconds);
        const label = asset.fileName;
        const clip = {
          id: newId(),
          assetId: asset.id,
          linkedClipId: null,
          startSeconds: action.startSeconds,
          durationSeconds,
          inPointSeconds,
          label,
        };
        noOverlap(track, clip);
        track.clips.push(clip);
        break;
      }
      case 'TrimClip': {
        const { clip } = need(action.clipId);
        const from = action.inSeconds ?? clip.inPointSeconds;
        withinSource(clip.assetId, from, from + (action.durationSeconds * (clip.speed ?? 1) || EPSILON * 2));
        const longer = action.durationSeconds > clip.durationSeconds + EPSILON;
        clip.inPointSeconds = from;
        clip.durationSeconds = action.durationSeconds;
        if (longer) noOverlap(need(action.clipId).track, clip);
        break;
      }
      case 'MoveClip': {
        const { track, clip } = need(action.clipId);
        if (action.startSeconds < 0) fail('it starts before the timeline.');
        const delta = action.startSeconds - clip.startSeconds;
        clip.startSeconds = action.startSeconds;
        noOverlap(track, clip);
        const partner = clip.linkedClipId ? findTimelineClip(draft, clip.linkedClipId) : null;
        if (partner) partner.clip.startSeconds += delta;
        break;
      }
      case 'RemoveClip': {
        const { clip } = need(action.clipId);
        const gone = new Set([clip.id, clip.linkedClipId]);
        for (const track of draft.tracks) track.clips = track.clips.filter((item) => !gone.has(item.id));
        break;
      }
      case 'SplitClip': {
        const { track, clip } = need(action.clipId);
        const left = action.atSeconds - clip.startSeconds;
        if (left <= EPSILON || left >= clip.durationSeconds - EPSILON)
          fail('the split point is not inside the clip.');
        track.clips.push({
          ...clip,
          id: newId(),
          linkedClipId: null,
          startSeconds: action.atSeconds,
          durationSeconds: clip.durationSeconds - left,
          inPointSeconds: clip.inPointSeconds + left * (clip.speed ?? 1),
        });
        clip.durationSeconds = left;
        break;
      }
      case 'ReorderClips': {
        const track = needTrack(action.trackId);
        const byId = new Map(track.clips.map((clip) => [clip.id, clip]));
        if (
          action.clipIds.length !== byId.size ||
          new Set(action.clipIds).size !== byId.size ||
          action.clipIds.some((id) => !byId.has(id))
        ) {
          fail(`it must list every clip on ${track.name} exactly once.`);
        }
        let cursor = 0;
        for (const id of action.clipIds) {
          const clip = byId.get(id)!;
          clip.startSeconds = cursor;
          cursor += clip.durationSeconds;
        }
        break;
      }
      case 'RippleDeleteRange': {
        const track = needTrack(action.trackId);
        const from = action.startSeconds;
        const to = from + action.durationSeconds;
        if (from < 0 || action.durationSeconds <= 0)
          fail('the range is empty or starts before the timeline.');
        if (!track.clips.some((clip) => clipEnd(clip) > from + EPSILON))
          fail('there are no clips in or after that range.');
        track.clips = track.clips.flatMap((clip) => {
          const end = clipEnd(clip);
          if (end <= from + EPSILON) return [clip];
          if (clip.startSeconds >= to - EPSILON)
            return [{ ...clip, startSeconds: clip.startSeconds - action.durationSeconds }];
          const pieces: TimelineClip[] = [];
          if (clip.startSeconds < from - EPSILON)
            pieces.push({ ...clip, durationSeconds: from - clip.startSeconds });
          if (end > to + EPSILON) {
            const id = pieces.length > 0 ? newId() : clip.id;
            const inPointSeconds = clip.inPointSeconds + (to - clip.startSeconds) * (clip.speed ?? 1);
            pieces.push({ ...clip, id, startSeconds: from, durationSeconds: end - to, inPointSeconds });
          }
          return pieces;
        });
        break;
      }
      case 'SetEffects': {
        const { track, clip } = need(action.clipId);
        if (track.kind !== 'VIDEO') fail('this effect needs a clip on a video track.');
        const problem = patchProblem(action.effects);
        if (problem) fail(problem);
        const { transitionIn } = action.effects;
        if (transitionIn && !track.clips.some((item) => item.id !== clip.id && Math.abs(clipEnd(item) - clip.startSeconds) < 0.02))
          fail('a transition needs a clip that ends where this one starts.');
        break;
      }
      case 'SetSpeed': {
        const { track, clip } = need(action.clipId);
        if (!(action.speed >= 0.25 && action.speed <= 4)) fail('the speed must be 0.25 to 4.');
        if (clip.speed === 0) fail('a still frame has no speed.');
        if (assets.find((asset) => asset.id === clip.assetId)?.kind === 'IMAGE') fail('a picture has no speed.');
        const partner = clip.linkedClipId ? findTimelineClip(draft, clip.linkedClipId) : null;
        const end = clipEnd(clip);
        const members = partner ? [clip, partner.clip] : [clip];
        const lead = clip.startSeconds;
        for (const member of members) {
          const change = (member.speed ?? 1) / action.speed;
          member.startSeconds = lead + (member.startSeconds - lead) * change;
          member.durationSeconds *= change;
          member.speed = action.speed;
        }
        const by = clipEnd(clip) - end;
        for (const moved of new Set([track, ...(partner ? [partner.track] : [])]))
          for (const item of moved.clips) if (!members.includes(item) && item.startSeconds >= end - EPSILON) item.startSeconds += by;
        break;
      }
      case 'InsertOnTop': {
        const asset = assets.find((item) => item.id === action.assetId) ?? fail(`media ${action.assetId} is not in this project.`);
        if (asset.kind === 'AUDIO') fail(`${asset.fileName} has no picture.`);
        const track = needTrack((trackForRole(draft, 'BROLL') ?? fail('the project has no B-roll track for it.')).id);
        if (action.startSeconds < 0) fail('it starts before the timeline.');
        withinSource(asset.id, action.inSeconds, action.outSeconds);
        const problem = layoutProblem(action.layout);
        if (problem) fail(problem);
        const clip = {
          id: newId(),
          assetId: asset.id,
          linkedClipId: null,
          startSeconds: action.startSeconds,
          durationSeconds: action.outSeconds - action.inSeconds,
          inPointSeconds: action.inSeconds,
          label: asset.fileName,
        };
        noOverlap(track, clip);
        track.clips.push(clip);
        break;
      }
      case 'AddText': {
        const { startSeconds, durationSeconds, text, style } = action;
        if (!text.trim() || text.length > 300) fail('the text must have 1 to 300 letters.');
        if (startSeconds < 0 || durationSeconds < 0.1) fail('the time is empty or before the timeline.');
        if (startSeconds >= timelineEnd(draft) - EPSILON) fail('it starts after the end of the video.');
        const { size, color, position } = style ?? {};
        if (size !== undefined && (size < 0.4 || size > 4)) fail('the size must be 0.4 to 4.');
        if (color !== undefined && !/^#[0-9a-f]{6}$/i.test(color)) fail('the color must look like #ffe14d.');
        if (position && [position.x, position.y].some((value) => value < 0 || value > 1)) fail('the place must be 0 to 1.');
        draft.texts!.push({ id: newId(), startSeconds, durationSeconds, text });
        break;
      }
      case 'RemoveText': {
        if (!draft.texts!.some((item) => item.id === action.textId)) fail(`text ${action.textId} is not on the video.`);
        draft.texts = draft.texts!.filter((item) => item.id !== action.textId);
        break;
      }
      case 'AddSound': {
        if (!soundEffect(action.soundId)) fail(`there is no sound "${action.soundId}". Sounds: ${names(SOUND_EFFECTS)}.`);
        if (action.startSeconds < 0) fail('it starts before the timeline.');
        break;
      }
      case 'ApplyPrimitive': {
        const { track, clip } = need(action.clipId);
        const params = Object.values(action.params);
        if (params.some((value) => !Number.isFinite(value))) fail('an effect value is not a number.');
        if (action.name === 'duck') {
          const partner = clip.linkedClipId ? findTimelineClip(draft, clip.linkedClipId) : null;
          if (track.kind !== 'AUDIO' && partner?.track.kind !== 'AUDIO')
            fail('ducking needs a clip on an audio track.');
          if (action.params.gainDb < -40 || action.params.gainDb > -1)
            fail('ducking must be between -40 and -1 dB.');
        } else if (track.kind !== 'VIDEO') fail('this effect needs a clip on a video track.');
        else if (action.name === 'punch_in') {
          const { scale, x, y } = action.params;
          if (scale < 1.05 || scale > 4 || x < 0 || x > 1 || y < 0 || y > 1)
            fail('zoom must be 1.05 to 4 with a position from 0 to 1.');
        } else {
          const { brightness, contrast, saturation } = action.params;
          if (Math.abs(brightness) > 1 || contrast < 0.5 || contrast > 2 || saturation < 0 || saturation > 3)
            fail('a colour value is out of range.');
        }
        break;
      }
    }
  });
}

/**
 * Turns the media vocabulary into edits of the current timeline. Kept segments cut down the matching clip when there is
 * one and are appended otherwise; ordering rearranges clips that exist and only adds media when none of it is placed yet.
 */
export function resolveTimelineActions(
  actions: LocalEditAction[],
  timeline: TimelineSummary,
  assets: MapAsset[],
  selectedClipId?: string | null,
): TimelineAction[] {
  const resolved: TimelineAction[] = [];
  const main =
    trackForRole(timeline, 'PRIMARY_VIDEO') ?? timeline.tracks.find((track) => track.kind === 'VIDEO');
  const needMain = () => {
    if (!main) throw new EditRequestError('The project has no video track.');
    return main;
  };
  let end = main ? trackEnd(main) : 0;
  const segments = new Map<string, { inSeconds: number; outSeconds: number; label?: string }[]>();
  for (const action of actions) {
    if (action.type === 'KeepSegment')
      segments.set(action.localAssetId, [...(segments.get(action.localAssetId) ?? []), action]);
  }
  for (const [assetId, keeps] of segments) {
    const track = needMain();
    const from = Math.min(...keeps.map((keep) => keep.inSeconds));
    const to = Math.max(...keeps.map((keep) => keep.outSeconds));
    const candidates = track.clips.filter(
      (clip) =>
        clip.assetId === assetId &&
        clip.speed !== 0 &&
        from >= clip.inPointSeconds - EPSILON &&
        to <= clip.inPointSeconds + clip.durationSeconds * (clip.speed ?? 1) + EPSILON,
    );
    const target =
      candidates.find((clip) => clip.id === selectedClipId) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    if (!target) {
      for (const keep of keeps) {
        const { inSeconds, outSeconds, label } = keep;
        resolved.push({
          type: 'InsertClipSegment',
          assetId,
          trackKind: 'VIDEO',
          trackRole: track.role,
          startSeconds: end,
          inSeconds,
          outSeconds,
          label,
        });
        end += outSeconds - inSeconds;
      }
      continue;
    }
    const cuts: { start: number; end: number }[] = [];
    let cursor = target.inPointSeconds;
    for (const keep of [...keeps].sort((a, b) => a.inSeconds - b.inSeconds)) {
      if (keep.inSeconds > cursor + EPSILON) cuts.push({ start: cursor, end: keep.inSeconds });
      cursor = Math.max(cursor, keep.outSeconds);
    }
    const speed = target.speed ?? 1;
    const sourceEnd = target.inPointSeconds + target.durationSeconds * speed;
    if (sourceEnd > cursor + EPSILON) cuts.push({ start: cursor, end: sourceEnd });
    for (const cut of cuts.reverse()) {
      resolved.push({
        type: 'RippleDeleteRange',
        trackId: track.id,
        startSeconds: target.startSeconds + (cut.start - target.inPointSeconds) / speed,
        durationSeconds: (cut.end - cut.start) / speed,
      });
    }
  }
  for (const action of actions) {
    if (action.type === 'KeepSegment') continue;
    if (action.type === 'InsertBroll') {
      const { inSeconds, outSeconds, atTimelineSeconds: startSeconds, localAssetId: assetId } = action;
      resolved.push({
        type: 'InsertClipSegment',
        assetId,
        trackKind: 'VIDEO',
        trackRole: 'BROLL',
        startSeconds,
        inSeconds,
        outSeconds,
        label: 'B-roll',
      });
    } else if (action.type === 'OrderClips') {
      const track = needMain();
      const rank = (clip: TimelineClip) => {
        const position = action.localAssetIds.indexOf(clip.assetId);
        return position === -1 ? action.localAssetIds.length : position;
      };
      if (track.clips.some((clip) => action.localAssetIds.includes(clip.assetId))) {
        const inPlace = [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds);
        const ordered = [...inPlace].sort((a, b) => rank(a) - rank(b) || a.startSeconds - b.startSeconds);
        if (ordered.some((clip, i) => clip !== inPlace[i])) {
          resolved.push({ type: 'ReorderClips', trackId: track.id, clipIds: ordered.map((clip) => clip.id) });
        }
      } else if (segments.size === 0) {
        for (const assetId of action.localAssetIds) {
          resolved.push({
            type: 'AddClip',
            assetId,
            trackKind: 'VIDEO',
            trackRole: track.role,
            startSeconds: end,
          });
          end += assetLength(assets.find((asset) => asset.id === assetId)) ?? 3;
        }
      }
    } else resolved.push(action);
  }
  return resolved;
}
