import { LocalTimelineEditAction, type ClipEffects, clipSpeed, type RationalTime, TextTitles } from '@acp/contracts';
import { soundEffect, soundFileName } from '@acp/media-local';
import {
  applyAddClip,
  applyMoveClip,
  applyRemoveClip,
  applySplitClip,
  applyTrimClip,
  type LocalProjectContent,
} from './local-project-content';
import { LocalProjectError } from './local-projects';
import { ZERO, addRational, compareRational, subtractRational, toSourceTime } from './local-rational';
import {
  applyAddTrack,
  applyLinkedMove,
  applyLinkedRemove,
  applyLinkedSplit,
  applyLinkedTrim,
  applySetClipEffects,
  assertSourceBounds,
  compactEffects,
  findClip,
  groupForClip,
  replaceClipInContent,
  sourceEndOf,
  requireTrack,
  withLinks,
  withTitles,
} from './local-timeline-ops';
import { applySpeed } from './local-speed';

const MAX_ACTIONS = 40;
/** Quietest gain the contract allows. Used on a picture clip once its sound plays from a detached audio clip. */
export const DETACHED_PICTURE_GAIN_DB = -40;

type Action<T extends LocalTimelineEditAction['type']> = Extract<LocalTimelineEditAction, { type: T }>;

export interface LocalEditBatchPayload {
  baseRevision: number;
  actions: LocalTimelineEditAction[];
}

/** For the store: every sound must be in the project by now. */
export function parseEditBatchPayload(value: unknown): LocalEditBatchPayload {
  const batch = parseBatchForSounds(value);
  if (batch.actions.some((action) => action.type === 'AddSound' && !action.assetId))
    throw new LocalProjectError('The timeline changed after this edit was prepared. Nothing was applied, so make the request again.', 'INVALID_INPUT');
  return batch;
}

export function parseBatchForSounds(value: unknown): LocalEditBatchPayload {
  if (!value || typeof value !== 'object')
    throw new LocalProjectError('Invalid ApplyEditBatch payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (!Number.isSafeInteger(record.baseRevision) || (record.baseRevision as number) < 0) {
    throw new LocalProjectError('Invalid timeline revision', 'INVALID_INPUT');
  }
  if (!Array.isArray(record.actions) || record.actions.length === 0)
    throw new LocalProjectError('There are no edits to apply.', 'INVALID_INPUT');
  if (record.actions.length > MAX_ACTIONS)
    throw new LocalProjectError(`Apply at most ${MAX_ACTIONS} edits at a time.`, 'INVALID_INPUT');
  const actions = record.actions.map((action, index) => {
    const parsed = LocalTimelineEditAction.safeParse(action);
    if (!parsed.success)
      throw new LocalProjectError(
        `Step ${index + 1} is not a supported edit. Nothing was changed.`,
        'INVALID_INPUT',
      );
    return parsed.data;
  });
  return { baseRevision: record.baseRevision as number, actions };
}

const ACTION_LABELS: Record<LocalTimelineEditAction['type'], string> = {
  AddClip: 'add clip',
  TrimClip: 'trim clip',
  MoveClip: 'move clip',
  RemoveClip: 'remove clip',
  ReorderClips: 'reorder clips',
  SplitClip: 'split clip',
  InsertClipSegment: 'insert segment',
  RippleDeleteRange: 'ripple delete',
  SetJCut: 'J-cut',
  SetLCut: 'L-cut',
  ApplyPrimitive: 'apply effect',
  SetEffects: 'change look',
  SetSpeed: 'change speed',
  InsertOnTop: 'put on top',
  AddText: 'add text',
  RemoveText: 'remove text',
  AddSound: 'add sound',
};

/** Runs actions in order against in-memory content. Any failure throws, so the caller never commits part of a batch. */
export function applyEditActions(
  current: LocalProjectContent,
  actions: LocalTimelineEditAction[],
  createId: () => string,
): LocalProjectContent {
  return actions.reduce((content, action, index) => {
    try {
      return applyEditAction(content, action, createId);
    } catch (error) {
      if (!(error instanceof LocalProjectError)) throw error;
      const reason = /[.!?]$/.test(error.message) ? error.message : `${error.message}.`;
      throw new LocalProjectError(
        `Step ${index + 1} (${ACTION_LABELS[action.type]}) could not be applied: ${reason} Nothing was changed.`,
        error.code,
      );
    }
  }, current);
}

function applyEditAction(
  content: LocalProjectContent,
  action: LocalTimelineEditAction,
  createId: () => string,
): LocalProjectContent {
  switch (action.type) {
    case 'AddClip':
    case 'InsertClipSegment':
      return applyAddClip(content, action, createId).content;
    case 'TrimClip':
      if (!action.inPoint && !action.outPoint && !action.duration)
        throw new LocalProjectError('Provide a trim or move field', 'INVALID_INPUT');
      return applyLinkedTrim(content, action, applyTrimClip).content;
    case 'MoveClip':
      return applyMove(content, action.clipId, action.start);
    case 'RemoveClip':
      return applyLinkedRemove(content, action, applyRemoveClip).content;
    case 'SplitClip':
      return applyLinkedSplit(content, action, createId, applySplitClip).content;
    case 'ReorderClips':
      return applyReorderClips(content, action);
    case 'RippleDeleteRange':
      return applyRippleDelete(content, action, createId);
    case 'SetJCut':
      return applyAudioOverlap(content, action.clipId, { lead: action.lead, lag: ZERO }, createId);
    case 'SetLCut':
      return applyAudioOverlap(content, action.clipId, { lead: ZERO, lag: action.lag }, createId);
    case 'ApplyPrimitive':
      return applyPrimitive(content, action);
    case 'SetEffects':
      return applyEffectsPatch(content, action);
    case 'SetSpeed':
      return applySpeed(content, action);
    case 'InsertOnTop': {
      const { assetId, start, inPoint, outPoint, layout, crop, silent } = action;
      const added = applyAddClip(content, { assetId, trackKind: 'VIDEO', trackRole: 'BROLL', start, inPoint, outPoint }, createId);
      return applySetClipEffects(added.content, { clipId: added.clipId, effects: { layout, ...(crop ? { crop } : {}), ...(silent ? { audio: { gainDb: -40 } } : {}) } }).content;
    }
    case 'AddText': {
      const { type: _type, ...title } = action;
      const titles = TextTitles.safeParse([...(content.composition.titles ?? []), { id: createId(), ...title }]);
      if (!titles.success) throw new LocalProjectError('That is too much text for one video.', 'INVALID_INPUT');
      return withTitles(content, titles.data);
    }
    case 'RemoveText': {
      const titles = content.composition.titles ?? [];
      if (!titles.some((title) => title.id === action.textId)) throw new LocalProjectError('That text was not found.', 'NOT_FOUND');
      return withTitles(content, titles.filter((title) => title.id !== action.textId));
    }
    case 'AddSound':
      return applyAddSound(content, action, createId);
  }
}

function applyEffectsPatch(content: LocalProjectContent, { clipId, effects }: Action<'SetEffects'>): LocalProjectContent {
  const found = findClip(content, clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.kind !== 'VIDEO') throw new LocalProjectError('This effect needs a video clip.', 'INVALID_INPUT');
  if (effects.layout !== undefined && found.clip.effects?.keyframes)
    throw new LocalProjectError('That picture moves with keyframes. Change its place in the Inspector.', 'INVALID_INPUT');
  const next: Record<string, unknown> = { ...found.clip.effects };
  for (const [name, value] of Object.entries(effects)) {
    if (value === null) delete next[name];
    else if (value !== undefined) next[name] = value;
  }
  return applySetClipEffects(content, { clipId, effects: compactEffects(next as ClipEffects) }).content;
}

/** Puts a sound of the app on a sound effects or music track that is free at that time, or on a new one. */
export function applyAddSound(content: LocalProjectContent, action: Omit<Action<'AddSound'>, 'type'>, createId: () => string, gainDb?: number): LocalProjectContent {
  const sound = soundEffect(action.soundId);
  if (!sound) throw new LocalProjectError('That sound is not in this version.', 'INVALID_INPUT');
  let next = content;
  let assetId = action.assetId;
  if (!assetId) {
    // Only when an edit is tried out: the store refuses a batch whose sounds are not in the project.
    assetId = createId();
    const trial = { id: assetId, kind: 'AUDIO' as const, fileName: soundFileName(sound), mimeType: 'audio/wav', sha256: assetId, durationSeconds: sound.seconds, width: null, height: null };
    next = { ...content, assets: [...content.assets, trial] };
  }
  const length = next.assets.find((asset) => asset.id === assetId)?.durationSeconds ?? sound.seconds;
  const at = action.start.numerator / action.start.denominator;
  const free = (list: LocalProjectContent) =>
    list.composition.tracks
      .filter((track) => track.kind === 'AUDIO' && track.role !== 'PRIMARY_AUDIO' && !track.locked)
      .sort((a, b) => Number(b.role === 'SFX') - Number(a.role === 'SFX') || a.sortIndex - b.sortIndex)
      .find((track) =>
        track.clips.every((clip) => {
          const start = clip.start.numerator / clip.start.denominator;
          return start >= at + length - 0.002 || start + clip.duration.numerator / clip.duration.denominator <= at + 0.002;
        }),
      );
  if (!free(next)) next = applyAddTrack(next, { kind: 'AUDIO', role: 'SFX', name: 'Sound effects' }, createId).content;
  return applyAddClip(next, { assetId, trackKind: 'AUDIO', trackId: free(next)!.id, start: action.start, ...(gainDb === undefined ? {} : { effects: { audio: { gainDb } } }) }, createId).content;
}

function applyMove(content: LocalProjectContent, clipId: string, start: RationalTime): LocalProjectContent {
  if (start.numerator < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  return applyLinkedMove(content, { clipId, start }, applyMoveClip).content;
}

/** Like the cloud command: the list names every clip on the track, and clips are packed end to end from zero. */
function applyReorderClips(
  content: LocalProjectContent,
  action: Action<'ReorderClips'>,
): LocalProjectContent {
  const track = requireTrack(content, action.trackId);
  if (track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const byId = new Map(track.clips.map((clip) => [clip.id, clip]));
  if (
    action.clipIds.length !== byId.size ||
    new Set(action.clipIds).size !== byId.size ||
    action.clipIds.some((id) => !byId.has(id))
  ) {
    throw new LocalProjectError('A reorder must list every clip on the track exactly once.', 'INVALID_INPUT');
  }
  let cursor = ZERO;
  const starts = new Map<string, RationalTime>();
  const partnerDeltas = new Map<string, RationalTime>();
  for (const clipId of action.clipIds) {
    const clip = byId.get(clipId)!;
    starts.set(clipId, cursor);
    const delta = subtractRational(cursor, clip.start);
    for (const partnerId of groupForClip(content, clipId)?.clipIds ?? []) {
      if (byId.has(partnerId)) continue;
      const known = partnerDeltas.get(partnerId);
      if (known && compareRational(known, delta) !== 0)
        throw new LocalProjectError('Linked clips would lose sync. Unlink them first.', 'INVALID_INPUT');
      partnerDeltas.set(partnerId, delta);
    }
    cursor = addRational(cursor, clip.duration);
  }
  const tracks = content.composition.tracks.map((item) => {
    if (item.id === track.id) {
      return {
        ...item,
        clips: action.clipIds.map((id, sortIndex) => ({
          ...byId.get(id)!,
          sortIndex,
          start: starts.get(id)!,
        })),
      };
    }
    return {
      ...item,
      clips: item.clips.map((clip) => {
        const delta = partnerDeltas.get(clip.id);
        if (!delta || delta.numerator === 0) return clip;
        if (item.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
        const start = addRational(clip.start, delta);
        if (start.numerator < 0)
          throw new LocalProjectError(
            'Linked clips cannot move before the timeline origin.',
            'INVALID_INPUT',
          );
        return { ...clip, start };
      }),
    };
  });
  return withLinks(content, tracks, content.linkGroups);
}

/** Cuts the range out of one track and closes the gap. Linked clips on other tracks are cut and moved with it. */
function applyRippleDelete(
  content: LocalProjectContent,
  action: Action<'RippleDeleteRange'>,
  createId: () => string,
): LocalProjectContent {
  if (requireTrack(content, action.trackId).locked)
    throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  if (action.start.numerator < 0)
    throw new LocalProjectError('The range cannot start before the timeline.', 'INVALID_INPUT');
  if (action.duration.numerator <= 0)
    throw new LocalProjectError('The range must have a length.', 'INVALID_INPUT');
  const rangeEnd = addRational(action.start, action.duration);
  let next = content;
  const clipsNow = () => requireTrack(next, action.trackId).clips;

  for (const boundary of [action.start, rangeEnd]) {
    for (const { id } of clipsNow()) {
      const { clip } = findClip(next, id)!;
      const inside =
        compareRational(clip.start, boundary) < 0 &&
        compareRational(addRational(clip.start, clip.duration), boundary) > 0;
      if (inside)
        next = applyLinkedSplit(next, { clipId: id, at: boundary }, createId, applySplitClip).content;
    }
  }
  let changed = false;
  for (const { id } of clipsNow()) {
    const found = findClip(next, id);
    if (!found || compareRational(found.clip.start, action.start) < 0) continue;
    if (compareRational(addRational(found.clip.start, found.clip.duration), rangeEnd) > 0) continue;
    next = applyLinkedRemove(next, { clipId: id }, applyRemoveClip).content;
    changed = true;
  }
  const moved = new Set<string>();
  for (const { id, start } of clipsNow()) {
    if (moved.has(id) || compareRational(start, rangeEnd) < 0) continue;
    for (const linkedId of groupForClip(next, id)?.clipIds ?? [id]) moved.add(linkedId);
    next = applyMove(next, id, subtractRational(start, action.duration));
    changed = true;
  }
  if (!changed) throw new LocalProjectError('There are no clips in or after that range.', 'INVALID_INPUT');
  return next;
}

/** J-cut (lead) and L-cut (lag): the linked audio covers the picture plus the overlap, keeping its own source sync. */
function applyAudioOverlap(
  content: LocalProjectContent,
  clipId: string,
  overlap: { lead: RationalTime; lag: RationalTime },
  createId: () => string,
): LocalProjectContent {
  if (
    overlap.lead.numerator < 0 ||
    overlap.lag.numerator < 0 ||
    overlap.lead.numerator + overlap.lag.numerator === 0
  ) {
    throw new LocalProjectError('The audio overlap must be longer than zero.', 'INVALID_INPUT');
  }
  const pair = ensureAudioPair(content, clipId, createId);
  const video = findClip(pair.content, pair.videoId)!.clip;
  const audio = findClip(pair.content, pair.audioId)!;
  if (audio.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const start = subtractRational(video.start, overlap.lead);
  if (start.numerator < 0)
    throw new LocalProjectError('The audio cannot start before the timeline.', 'INVALID_INPUT');
  const speed = clipSpeed(audio.clip);
  const inPoint = addRational(audio.clip.inPoint, toSourceTime(subtractRational(start, audio.clip.start), speed));
  const duration = addRational(addRational(video.duration, overlap.lead), overlap.lag);
  const shortage =
    overlap.lead.numerator > 0
      ? 'There is not enough audio before this clip for that J-cut.'
      : 'There is not enough audio after this clip for that L-cut.';
  if (inPoint.numerator < 0) throw new LocalProjectError(shortage, 'INVALID_INPUT');
  assertSourceBounds(pair.content, audio.clip.assetId, inPoint, toSourceTime(duration, speed), null, shortage);
  return replaceClipInContent(pair.content, {
    ...audio.clip,
    start,
    duration,
    inPoint,
    outPoint: sourceEndOf(inPoint, duration, speed),
  });
}

function ensureAudioPair(
  content: LocalProjectContent,
  clipId: string,
  createId: () => string,
): { content: LocalProjectContent; videoId: string; audioId: string } {
  const found = findClip(content, clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  const group = groupForClip(content, clipId);
  if (group) {
    const wanted = found.track.kind === 'VIDEO' ? 'AUDIO' : 'VIDEO';
    const partnerId = group.clipIds.find((id) => findClip(content, id)?.track.kind === wanted);
    if (!partnerId)
      throw new LocalProjectError('J-cuts and L-cuts need a linked video and audio clip.', 'INVALID_INPUT');
    return found.track.kind === 'VIDEO'
      ? { content, videoId: clipId, audioId: partnerId }
      : { content, videoId: partnerId, audioId: clipId };
  }
  if (found.track.kind !== 'VIDEO')
    throw new LocalProjectError(
      'Select the video clip, or a linked pair, for a J-cut or L-cut.',
      'INVALID_INPUT',
    );
  if (found.track.role !== 'PRIMARY_VIDEO')
    throw new LocalProjectError('J-cuts and L-cuts work on the primary video track.', 'INVALID_INPUT');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  if (content.assets.find((asset) => asset.id === found.clip.assetId)?.kind !== 'VIDEO') {
    throw new LocalProjectError('That clip has no sound to offset.', 'INVALID_INPUT');
  }
  const audioTrack = content.composition.tracks.find((track) => track.role === 'PRIMARY_AUDIO');
  if (!audioTrack) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  if (audioTrack.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');

  if (clipSpeed(found.clip) === 0) throw new LocalProjectError('That clip has no sound to offset.', 'INVALID_INPUT');

  // The picture clip plays its own embedded sound, so detaching moves its level to the new clip and turns the picture down.
  const { clip } = found;
  const audioId = createId();
  const audio = {
    ...clip,
    id: audioId,
    trackId: audioTrack.id,
    sortIndex: audioTrack.clips.reduce((max, item) => Math.max(max, item.sortIndex), -1) + 1,
    effects: compactEffects({
      ...(clip.effects?.audio ? { audio: clip.effects.audio } : {}),
      ...(clip.effects?.speed !== undefined ? { speed: clip.effects.speed } : {}),
      ...(clip.effects?.retimed ? { retimed: clip.effects.retimed } : {}),
    }),
  };
  const picture = { ...clip, effects: { ...clip.effects, audio: { gainDb: DETACHED_PICTURE_GAIN_DB } } };
  const tracks = replaceClipInContent(content, picture).composition.tracks.map((track) =>
    track.id === audioTrack.id ? { ...track, clips: [...track.clips, audio] } : track,
  );
  return {
    content: withLinks(content, tracks, [
      ...content.linkGroups,
      { id: createId(), clipIds: [clipId, audioId] },
    ]),
    videoId: clipId,
    audioId,
  };
}

function applyPrimitive(content: LocalProjectContent, action: Action<'ApplyPrimitive'>): LocalProjectContent {
  const found = findClip(content, action.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  const target = action.name === 'duck' ? duckTarget(content, found) : found;
  if (action.name !== 'duck' && target.track.kind !== 'VIDEO')
    throw new LocalProjectError('This effect needs a video clip.', 'INVALID_INPUT');
  const effects: ClipEffects = { ...target.clip.effects, ...primitiveEffects(action, target.clip.effects) };
  return applySetClipEffects(content, { clipId: target.clip.id, effects }).content;
}

function primitiveEffects(
  { name, params }: Action<'ApplyPrimitive'>,
  before: ClipEffects | null,
): ClipEffects {
  switch (name) {
    case 'punch_in':
      return { transform: { scale: params.scale ?? 1.25, x: params.x ?? 0.5, y: params.y ?? 0.5 } };
    case 'color':
      return {
        color: {
          brightness: params.brightness ?? 0.04,
          contrast: params.contrast ?? 1.08,
          saturation: params.saturation ?? 1.12,
        },
      };
    case 'duck':
      return { audio: { ...before?.audio, duckUnderBrollDb: params.gainDb ?? -18 } };
    case 'reframe':
      // The cloud command invents a focus point. Without real subject detection the caller has to supply one.
      if (params.x === undefined || params.y === undefined)
        throw new LocalProjectError('Reframing needs a focus point on this device.', 'INVALID_INPUT');
      return { transform: { scale: params.scale ?? 1.35, x: params.x, y: params.y } };
    case 'captions':
      // The cloud command inserts placeholder phrases, which must never land in a real edit.
      throw new LocalProjectError(
        'Automatic captions need a transcript, which is not available on this device.',
        'INVALID_INPUT',
      );
  }
}

function duckTarget(
  content: LocalProjectContent,
  found: NonNullable<ReturnType<typeof findClip>>,
): NonNullable<ReturnType<typeof findClip>> {
  if (found.track.kind === 'AUDIO') return found;
  const linked = (groupForClip(content, found.clip.id)?.clipIds ?? [])
    .map((id) => findClip(content, id))
    .find((item) => item?.track.kind === 'AUDIO');
  if (linked) return linked;
  const track = content.composition.tracks.find((item) => item.role === 'PRIMARY_AUDIO');
  const clip = track?.clips[0];
  if (!track || !clip)
    throw new LocalProjectError('Add an audio clip before lowering it under B-roll.', 'INVALID_INPUT');
  return { track, clip };
}
