import {
  ClipCaptions,
  ClipEffects,
  ClipGroup,
  clipSpeed,
  rationalSeconds,
  TextTitles,
  TimelineMarkers,
  type ClipKeyframe,
  type ClipView,
  type CompositionView,
  type RationalTime,
  type TrackKind,
  type TrackRole,
  type TrackView,
} from '@acp/contracts';
import { cutPart, keyframeAt, retimePart, splitPoints } from '@acp/media-local';
import { LocalProjectError } from './local-projects';
import type { LocalLinkGroup, LocalProjectContent } from './local-project-content';
import { ZERO, addRational, compareRational, subtractRational, toSourceTime, toTimelineTime } from './local-rational';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_TRACK_NAME = 80;

export interface LocalAddTrackPayload {
  kind: TrackKind;
  role?: TrackRole;
  name?: string;
  trackId?: string;
}

export interface LocalRenameTrackPayload {
  trackId: string;
  name: string;
}

export interface LocalReorderTracksPayload {
  trackIds: string[];
}

export interface LocalRemoveTrackPayload {
  trackId: string;
  relocateToTrackId?: string;
}

export interface LocalLinkClipsPayload {
  clipIds: string[];
  groupId?: string;
}

export interface LocalUnlinkClipsPayload {
  clipIds?: string[];
  groupId?: string;
}

export function parseLinkGroups(value: unknown, clipIds: Set<string>): LocalLinkGroup[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  const seenGroups = new Set<string>();
  const seenClips = new Set<string>();
  return value.map((item) => {
    if (!item || typeof item !== 'object') throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
    const record = item as Record<string, unknown>;
    const id = assertUuid(record.id, 'This local project content is corrupt and was left unchanged.');
    if (seenGroups.has(id) || !Array.isArray(record.clipIds) || record.clipIds.length < 2) {
      throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
    }
    seenGroups.add(id);
    const groupClips = record.clipIds.map((clipId) => assertUuid(clipId, 'This local project content is corrupt and was left unchanged.'));
    if (new Set(groupClips).size !== groupClips.length) {
      throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
    }
    for (const clipId of groupClips) {
      if (!clipIds.has(clipId) || seenClips.has(clipId)) {
        throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
      }
      seenClips.add(clipId);
    }
    return { id, clipIds: groupClips };
  });
}

export function parseAddTrackPayload(value: unknown): LocalAddTrackPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid AddTrack payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (record.kind !== 'VIDEO' && record.kind !== 'AUDIO') throw new LocalProjectError('Invalid track type', 'INVALID_INPUT');
  const payload: LocalAddTrackPayload = { kind: record.kind };
  if (record.role !== undefined) {
    if (!isTrackRole(record.role)) throw new LocalProjectError('Invalid track identity', 'INVALID_INPUT');
    payload.role = record.role;
  }
  if (record.name !== undefined) payload.name = parseTrackName(record.name);
  if (record.trackId !== undefined) payload.trackId = assertUuid(record.trackId, 'Invalid track id');
  return payload;
}

export function parseRenameTrackPayload(value: unknown): LocalRenameTrackPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid RenameTrack payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  return { trackId: assertUuid(record.trackId, 'Invalid track id'), name: parseTrackName(record.name) };
}

export function parseReorderTracksPayload(value: unknown): LocalReorderTracksPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid ReorderTracks payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.trackIds) || record.trackIds.length === 0) {
    throw new LocalProjectError('Invalid reorder positions', 'INVALID_INPUT');
  }
  return { trackIds: record.trackIds.map((id) => assertUuid(id, 'Invalid track id')) };
}

export function parseRemoveTrackPayload(value: unknown): LocalRemoveTrackPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid RemoveTrack payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalRemoveTrackPayload = { trackId: assertUuid(record.trackId, 'Invalid track id') };
  if (record.relocateToTrackId !== undefined) payload.relocateToTrackId = assertUuid(record.relocateToTrackId, 'Invalid track id');
  return payload;
}

export function parseLinkClipsPayload(value: unknown): LocalLinkClipsPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid LinkClips payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.clipIds) || record.clipIds.length < 2) {
    throw new LocalProjectError('Link at least two clips.', 'INVALID_INPUT');
  }
  const clipIds = record.clipIds.map((id) => assertUuid(id, 'Invalid clip id'));
  if (new Set(clipIds).size !== clipIds.length) throw new LocalProjectError('A clip cannot be linked twice in the same group.', 'INVALID_INPUT');
  const payload: LocalLinkClipsPayload = { clipIds };
  if (record.groupId !== undefined) payload.groupId = assertUuid(record.groupId, 'Invalid link group id');
  return payload;
}

export function parseUnlinkClipsPayload(value: unknown): LocalUnlinkClipsPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid UnlinkClips payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalUnlinkClipsPayload = {};
  if (record.groupId !== undefined) payload.groupId = assertUuid(record.groupId, 'Invalid link group id');
  if (record.clipIds !== undefined) {
    if (!Array.isArray(record.clipIds) || record.clipIds.length === 0) throw new LocalProjectError('Invalid clip id', 'INVALID_INPUT');
    payload.clipIds = record.clipIds.map((id) => assertUuid(id, 'Invalid clip id'));
  }
  if (!payload.groupId && !payload.clipIds) throw new LocalProjectError('Choose a link group or clips to unlink.', 'INVALID_INPUT');
  return payload;
}

export interface LocalSetClipEffectsPayload {
  clipId: string;
  effects: ClipEffects | null;
}

export interface LocalSetTrackStatePayload {
  trackId: string;
  muted?: boolean;
  locked?: boolean;
}

/** Effects read back from disk: absent stays null so projects saved before effects existed still open. */
export function parseStoredEffects(value: unknown): ClipEffects | null {
  if (value == null) return null;
  const parsed = ClipEffects.safeParse(value);
  if (parsed.success) return parsed.data;
  const newer = parsed.error.issues.some((issue) => issue.code === 'unrecognized_keys');
  throw new LocalProjectError(
    newer
      ? 'This project was made in a newer version of ClipAide, and was left unchanged. Update ClipAide to open it.'
      : 'This local project content is corrupt and was left unchanged.',
    'CORRUPT',
  );
}

export function parseSetClipEffectsPayload(value: unknown): LocalSetClipEffectsPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid SetClipEffects payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const clipId = assertUuid(record.clipId, 'Invalid clip id');
  if (record.effects === null) return { clipId, effects: null };
  const parsed = ClipEffects.safeParse(record.effects);
  if (!parsed.success) throw new LocalProjectError('Those clip settings are out of range.', 'INVALID_INPUT');
  return { clipId, effects: compactEffects(parsed.data) };
}

export function parseSetTrackStatePayload(value: unknown): LocalSetTrackStatePayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid SetTrackState payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalSetTrackStatePayload = { trackId: assertUuid(record.trackId, 'Invalid track id') };
  for (const key of ['muted', 'locked'] as const) {
    if (record[key] === undefined) continue;
    if (typeof record[key] !== 'boolean') throw new LocalProjectError('Invalid track state', 'INVALID_INPUT');
    payload[key] = record[key];
  }
  if (payload.muted === undefined && payload.locked === undefined) throw new LocalProjectError('Choose whether to mute or lock the track.', 'INVALID_INPUT');
  return payload;
}

/** The speed belongs to the length and the file of the clip, so other settings never change it. */
function keepSpeed(effects: ClipEffects | null, { speed, retimed }: Pick<ClipEffects, 'speed' | 'retimed'> = {}): ClipEffects | null {
  const { speed: _speed, retimed: _retimed, ...rest } = effects ?? {};
  return compactEffects({ ...rest, ...(speed === undefined ? {} : { speed }), ...(retimed ? { retimed } : {}) });
}

/** Applies to this clip only. Linked partners keep their own look and level. */
export function applySetClipEffects(
  current: LocalProjectContent,
  payload: LocalSetClipEffectsPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  return {
    content: { ...replaceClipInContent(current, { ...found.clip, effects: keepSpeed(payload.effects, found.clip.effects ?? undefined) }), revision: current.revision + 1 },
    inverse: { type: 'SetClipEffects', payload: { clipId: found.clip.id, effects: found.clip.effects } },
  };
}

export interface LocalSetCaptionsPayload {
  baseRevision: number;
  clips: { clipId: string; captions: ClipCaptions }[];
}

export function parseSetCaptionsPayload(value: unknown): LocalSetCaptionsPayload {
  const invalid = (): never => {
    throw new LocalProjectError('Invalid captions', 'INVALID_INPUT');
  };
  const { baseRevision, clips } = (value ?? {}) as Record<string, unknown>;
  if (typeof baseRevision !== 'number' || !Number.isInteger(baseRevision) || !Array.isArray(clips) || clips.length === 0 || clips.length > 200) return invalid();
  return {
    baseRevision,
    clips: clips.map((item) => {
      const { clipId, captions } = (item ?? {}) as Record<string, unknown>;
      const parsed = ClipCaptions.safeParse(captions);
      return typeof clipId === 'string' && parsed.success ? { clipId, captions: parsed.data } : invalid();
    }),
  };
}

/** Replaces the captions of these clips and keeps every other effect. */
export function withCaptions(current: LocalProjectContent, clips: LocalSetCaptionsPayload['clips']): LocalProjectContent {
  return clips.reduce(
    (content, { clipId, captions }) => applySetClipEffects(content, { clipId, effects: { ...findClip(content, clipId)?.clip.effects, captions } }).content,
    current,
  );
}

export function applySetTrackState(
  current: LocalProjectContent,
  payload: LocalSetTrackStatePayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const track = requireTrack(current, payload.trackId);
  const next = { ...track, muted: payload.muted ?? track.muted, locked: payload.locked ?? track.locked };
  return {
    content: withTracks(
      current,
      current.composition.tracks.map((item) => (item.id === track.id ? next : item)),
    ),
    inverse: { type: 'SetTrackState', payload: { trackId: track.id, muted: track.muted, locked: track.locked } },
  };
}

/** What belongs to the start of a clip stays on the left half of a split, and what belongs to its end on the right half. */
export function splitEffects(effects: ClipEffects | null, leftDuration: RationalTime): { left: ClipEffects | null; right: ClipEffects | null } {
  const halves = splitTimed(effects, leftDuration);
  const without = (half: ClipEffects | null, ends: 'fadeInSeconds' | 'fadeOutSeconds'): ClipEffects | null => {
    if (!half) return null;
    const next = { ...half };
    delete next[ends];
    if (ends === 'fadeInSeconds') delete next.transitionIn;
    if (next.moves) {
      const { [ends === 'fadeInSeconds' ? 'in' : 'out']: _end, ...moves } = next.moves;
      if (Object.keys(moves).length > 0) next.moves = moves;
      else delete next.moves;
    }
    if (next.audio) {
      const audio = { ...next.audio };
      delete audio[ends];
      if (Object.keys(audio).length > 0) next.audio = audio;
      else delete next.audio;
    }
    return compactEffects(next);
  };
  return { left: without(halves.left, 'fadeOutSeconds'), right: without(halves.right, 'fadeInSeconds') };
}

/** Captions and keyframes are relative to the clip start, so a split divides them. See `cutPart` for a caption across the cut. */
export function splitTimed(effects: ClipEffects | null, leftDuration: RationalTime): { left: ClipEffects | null; right: ClipEffects | null } {
  if (!effects?.captions && !effects?.keyframes && !effects?.audio?.points) return { left: effects, right: effects };
  const at = leftDuration.numerator / leftDuration.denominator;
  if (effects.audio?.points) {
    const { points, ...audio } = effects.audio;
    const volume = splitPoints(points, at);
    const { audio: _audio, ...others } = effects;
    const halves = splitTimed(compactEffects(others), leftDuration);
    return { left: { ...halves.left, audio: { ...audio, points: volume.left } }, right: { ...halves.right, audio: { ...audio, points: volume.right } } };
  }
  const { captions, keyframes, ...rest } = effects;
  type Cues = NonNullable<typeof captions>['cues'];
  const half = (cues: Cues, keys: ClipKeyframe[]): ClipEffects | null =>
    compactEffects({ ...rest, ...(captions && cues.length > 0 ? { captions: { ...captions, cues } } : {}), ...(keys.length > 0 ? { keyframes: keys } : {}) });
  const cues = captions?.cues ?? [];
  const keys = keyframes ?? [];
  // A key at the cut itself keeps the movement the same on both sides.
  const cut = keys.length > 0 ? [{ ...keyframeAt(keys, at), at }] : [];
  const later = [...(at > 0 ? cut : []), ...keys.filter((key) => key.at > at)].slice(0, MAX_KEYFRAMES);
  return {
    left: half(
      cues.flatMap((cue) => cutPart(cue, at).before ?? []),
      [...keys.filter((key) => key.at < at).slice(0, MAX_KEYFRAMES - 1), ...cut],
    ),
    right: half(
      cues.flatMap((cue) => cutPart(cue, at).after ?? []).map((cue) => retimePart(cue, 1, -at)),
      later.map((key) => ({ ...key, at: key.at - at })),
    ),
  };
}

const MAX_KEYFRAMES = 60;

/** Stretches what is timed inside a clip along with the clip. */
export function retimeEffects(effects: ClipEffects | null, by: number): ClipEffects | null {
  if (!effects) return null;
  const { captions, keyframes, audio } = effects;
  return {
    ...effects,
    ...(captions ? { captions: { ...captions, cues: captions.cues.map((cue) => retimePart(cue, by)) } } : {}),
    ...(keyframes ? { keyframes: keyframes.map((key) => ({ ...key, at: key.at * by })) } : {}),
    ...(audio?.points ? { audio: { ...audio, points: audio.points.map((point) => ({ ...point, at: point.at * by })) } } : {}),
  };
}

/** Keeps captions on their words, and keyframes on their moments, when the start of a clip moves inside its source. */
export function shiftTimed(clip: ClipView, inPoint: RationalTime): ClipEffects | null {
  const by = subtractRational(inPoint, clip.inPoint);
  const speed = clipSpeed(clip);
  const { effects } = clip;
  if (by.numerator === 0 || speed === 0 || (!effects?.captions && !effects?.keyframes && !effects?.audio?.points)) return effects;
  return splitTimed(effects, toTimelineTime(by, speed)).right;
}

export function compactEffects(effects: ClipEffects): ClipEffects | null {
  return Object.values(effects).some((value) => value !== undefined) ? effects : null;
}

export function applyAddTrack(
  current: LocalProjectContent,
  payload: LocalAddTrackPayload,
  createId: () => string,
): { content: LocalProjectContent; inverse: Record<string, unknown>; trackId: string } {
  const trackId = payload.trackId ?? createId();
  if (current.composition.tracks.some((track) => track.id === trackId)) {
    throw new LocalProjectError('A track with this id already exists.', 'DUPLICATE');
  }
  const role = payload.role ?? (payload.kind === 'AUDIO' ? 'MUSIC' : 'BROLL');
  assertRoleMatchesKind(payload.kind, role);
  const name = payload.name ?? defaultTrackName(current, payload.kind);
  const sortIndex = current.composition.tracks.reduce((max, track) => Math.max(max, track.sortIndex), -1) + 1;
  const track: TrackView = { id: trackId, kind: payload.kind, role, name, sortIndex, muted: false, locked: false, clips: [] };
  return {
    trackId,
    content: withTracks(current, [...current.composition.tracks, track]),
    inverse: { type: 'RemoveTrack', payload: { trackId } },
  };
}

export function applyRenameTrack(
  current: LocalProjectContent,
  payload: LocalRenameTrackPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const track = requireTrack(current, payload.trackId);
  return {
    content: withTracks(
      current,
      current.composition.tracks.map((item) => (item.id === track.id ? { ...item, name: payload.name } : item)),
    ),
    inverse: { type: 'RenameTrack', payload: { trackId: track.id, name: track.name } },
  };
}

export function applyReorderTracks(
  current: LocalProjectContent,
  payload: LocalReorderTracksPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const existing = current.composition.tracks.map((track) => track.id);
  if (payload.trackIds.length !== existing.length || new Set(payload.trackIds).size !== existing.length) {
    throw new LocalProjectError('Invalid reorder positions', 'INVALID_INPUT');
  }
  if (payload.trackIds.some((id) => !existing.includes(id))) throw new LocalProjectError('Invalid reorder positions', 'INVALID_INPUT');
  const byId = new Map(current.composition.tracks.map((track) => [track.id, track]));
  const tracks = payload.trackIds.map((id, index) => ({ ...byId.get(id)!, sortIndex: index }));
  return {
    content: withTracks(current, tracks),
    inverse: { type: 'ReorderTracks', payload: { trackIds: [...current.composition.tracks].sort((a, b) => a.sortIndex - b.sortIndex).map((track) => track.id) } },
  };
}

export function applyRemoveTrack(
  current: LocalProjectContent,
  payload: LocalRemoveTrackPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const track = requireTrack(current, payload.trackId);
  const remaining = current.composition.tracks.filter((item) => item.id !== track.id);
  if (!remaining.some((item) => item.kind === 'VIDEO') || !remaining.some((item) => item.kind === 'AUDIO')) {
    throw new LocalProjectError('The timeline must keep at least one video track and one audio track.', 'INVALID_INPUT');
  }
  if (track.clips.length > 0 && !payload.relocateToTrackId) {
    throw new LocalProjectError('This track still contains clips. Move them to another compatible track before removal.', 'INVALID_INPUT');
  }
  let nextTracks = remaining;
  if (track.clips.length > 0) {
    const target = requireTrack(current, payload.relocateToTrackId!);
    if (target.id === track.id) throw new LocalProjectError('Choose a different track for the clips.', 'INVALID_INPUT');
    if (target.kind !== track.kind) throw new LocalProjectError('Clips can only move to a compatible track.', 'INVALID_INPUT');
    if (target.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
    const moved = track.clips.map((clip, index) => ({
      ...clip,
      trackId: target.id,
      sortIndex: (target.clips.length === 0 ? 0 : Math.max(...target.clips.map((item) => item.sortIndex)) + 1) + index,
    }));
    nextTracks = remaining.map((item) => (item.id === target.id ? { ...item, clips: [...item.clips, ...moved] } : item));
  }
  return {
    content: snapshotRestore(current, nextTracks, current.linkGroups),
    inverse: restoreInverse(current),
  };
}

export function applyLinkClips(
  current: LocalProjectContent,
  payload: LocalLinkClipsPayload,
  createId: () => string,
): { content: LocalProjectContent; inverse: Record<string, unknown>; groupId: string } {
  const clips = payload.clipIds.map((clipId) => {
    const found = findClip(current, clipId);
    if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
    return found.clip;
  });
  for (const clip of clips) {
    const existing = groupForClip(current, clip.id);
    if (existing) throw new LocalProjectError('One of the selected clips is already linked. Unlink it first.', 'INVALID_INPUT');
  }
  const kinds = new Set(clips.map((clip) => current.composition.tracks.find((track) => track.id === clip.trackId)?.kind));
  if (kinds.size < 2) throw new LocalProjectError('Link compatible video and audio clips.', 'INVALID_INPUT');
  const groupId = payload.groupId ?? createId();
  if (current.linkGroups.some((group) => group.id === groupId)) throw new LocalProjectError('A link group with this id already exists.', 'DUPLICATE');
  const linkGroups = [...current.linkGroups, { id: groupId, clipIds: [...payload.clipIds] }];
  return {
    groupId,
    content: withLinks(current, current.composition.tracks, linkGroups),
    inverse: { type: 'UnlinkClips', payload: { groupId } },
  };
}

export function applyUnlinkClips(
  current: LocalProjectContent,
  payload: LocalUnlinkClipsPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  let linkGroups = current.linkGroups;
  if (payload.groupId) {
    if (!linkGroups.some((group) => group.id === payload.groupId)) throw new LocalProjectError('That link group was not found.', 'NOT_FOUND');
    linkGroups = linkGroups.filter((group) => group.id !== payload.groupId);
  }
  if (payload.clipIds) {
    const removing = new Set(payload.clipIds);
    linkGroups = linkGroups
      .map((group) => ({ ...group, clipIds: group.clipIds.filter((clipId) => !removing.has(clipId)) }))
      .filter((group) => group.clipIds.length >= 2);
  }
  if (JSON.stringify(linkGroups) === JSON.stringify(current.linkGroups)) {
    throw new LocalProjectError('Those clips are not linked.', 'INVALID_INPUT');
  }
  return {
    content: withLinks(current, current.composition.tracks, linkGroups),
    inverse: restoreInverse(current),
  };
}

export function applyRepairLinks(current: LocalProjectContent): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const clipIds = new Set(allClips(current).map((clip) => clip.id));
  const linkGroups = current.linkGroups
    .map((group) => ({ ...group, clipIds: group.clipIds.filter((clipId) => clipIds.has(clipId)) }))
    .filter((group) => group.clipIds.length >= 2);
  return {
    content: withLinks(current, current.composition.tracks, linkGroups),
    inverse: restoreInverse(current),
  };
}

export function applyLinkedMove(
  current: LocalProjectContent,
  payload: { clipId: string; start: RationalTime; trackId?: string },
  fallback: (current: LocalProjectContent, payload: { clipId: string; start: RationalTime; trackId?: string }) => { content: LocalProjectContent; inverse: Record<string, unknown> },
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const group = groupForClip(current, payload.clipId);
  if (!group) return fallback(current, payload);
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  const delta = subtractRational(payload.start, found.clip.start);
  const members = group.clipIds.map((clipId) => findClip(current, clipId)!);
  for (const member of members) {
    if (member.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
    if (compareRational(addRational(member.clip.start, delta), ZERO) < 0) {
      throw new LocalProjectError('Linked clips cannot move before the timeline origin.', 'INVALID_INPUT');
    }
  }
  const movedPrimary = fallback(current, payload).content;
  let next = movedPrimary;
  for (const member of members) {
    if (member.clip.id === payload.clipId) continue;
    const start = addRational(member.clip.start, delta);
    next = replaceClipInContent(next, { ...findClip(next, member.clip.id)!.clip, start });
  }
  return { content: { ...next, revision: current.revision + 1, linkGroups: current.linkGroups }, inverse: restoreInverse(current) };
}

export interface LinkedSplitReplayIds {
  rightClipId?: string;
  partnerRightClipIds?: Record<string, string>;
  rightGroupId?: string;
}

/**
 * Linked clips stay synchronised by timeline-to-source mapping:
 * sourceTime(t) = inPoint + (t - start) * speed. A trim may change a partner only
 * inside the timeline range actually removed or extended by the primary edit.
 * Partner media outside that range is left unchanged. If preserving that
 * invariant would require cutting a partner interior, the trim is rejected.
 */
export function applyLinkedTrim(
  current: LocalProjectContent,
  payload: { clipId: string; start?: RationalTime; duration?: RationalTime; inPoint?: RationalTime; outPoint?: RationalTime | null },
  fallback: (
    current: LocalProjectContent,
    payload: { clipId: string; start?: RationalTime; duration?: RationalTime; inPoint?: RationalTime; outPoint?: RationalTime | null },
  ) => { content: LocalProjectContent; inverse: Record<string, unknown> },
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const group = groupForClip(current, payload.clipId);
  if (!group) return fallback(current, payload);
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  const nextPrimary = fallback(current, payload).content;
  const trimmed = findClip(nextPrimary, payload.clipId)!.clip;
  const oldStart = found.clip.start;
  const oldEnd = addRational(found.clip.start, found.clip.duration);
  const newStart = trimmed.start;
  const newEnd = addRational(trimmed.start, trimmed.duration);
  /** How much later in the source a moment of the timeline now is, counted in timeline time. */
  const speed = clipSpeed(found.clip);
  const slip =
    speed === 0
      ? ZERO
      : subtractRational(toTimelineTime(subtractRational(trimmed.inPoint, found.clip.inPoint), speed), subtractRational(trimmed.start, found.clip.start));
  let next = nextPrimary;
  for (const clipId of group.clipIds) {
    if (clipId === payload.clipId) continue;
    const member = findClip(current, clipId);
    if (!member) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
    if (member.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
    const updated = trimLinkedPartner(member.clip, oldStart, oldEnd, newStart, newEnd, slip);
    if (compareRational(updated.start, ZERO) < 0 || compareRational(updated.duration, ZERO) <= 0 || compareRational(updated.inPoint, ZERO) < 0) {
      throw new LocalProjectError('Linked trim would break synchronisation or source boundaries.', 'INVALID_INPUT');
    }
    assertSourceBounds(current, updated.assetId, updated.inPoint, toSourceTime(updated.duration, clipSpeed(updated)));
    next = replaceClipInContent(next, updated);
  }
  return { content: { ...next, revision: current.revision + 1, linkGroups: current.linkGroups }, inverse: restoreInverse(current) };
}

export function applyLinkedSplit(
  current: LocalProjectContent,
  payload: { clipId: string; at: RationalTime },
  createId: () => string,
  fallback: (
    current: LocalProjectContent,
    payload: { clipId: string; at: RationalTime },
    createId: () => string,
    rightClipId?: string,
  ) => { content: LocalProjectContent; inverse: Record<string, unknown>; rightClipId: string },
  replay: LinkedSplitReplayIds = {},
): {
  content: LocalProjectContent;
  inverse: Record<string, unknown>;
  rightClipId: string;
  partnerRightClipIds: Record<string, string>;
  rightGroupId: string | null;
} {
  const group = groupForClip(current, payload.clipId);
  const replaying = Boolean(replay.rightClipId);
  if (group) {
    for (const clipId of group.clipIds) {
      const member = findClip(current, clipId);
      if (!member) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
      if (member.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
      const end = addRational(member.clip.start, member.clip.duration);
      if (compareRational(payload.at, member.clip.start) <= 0 || compareRational(payload.at, end) >= 0) {
        throw new LocalProjectError('Linked split requires the playhead to be inside every linked clip.', 'INVALID_INPUT');
      }
    }
  }
  const rightClipId = replay.rightClipId ?? createId();
  const partnerRightClipIds: Record<string, string> = {};
  let rightGroupId: string | null = null;
  if (group) {
    const partners = group.clipIds.filter((clipId) => clipId !== payload.clipId);
    if (replaying) {
      if (!replay.rightGroupId || !replay.partnerRightClipIds) {
        throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
      }
      for (const clipId of partners) {
        const stored = replay.partnerRightClipIds[clipId];
        if (!stored) throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
        partnerRightClipIds[clipId] = stored;
      }
      rightGroupId = replay.rightGroupId;
    } else {
      for (const clipId of partners) partnerRightClipIds[clipId] = createId();
      rightGroupId = createId();
    }
  }
  const primary = fallback(current, payload, createId, rightClipId);
  if (!group) {
    return { ...primary, partnerRightClipIds, rightGroupId };
  }
  let next = primary.content;
  const rightIds = [primary.rightClipId];
  const leftIds = [payload.clipId];
  for (const clipId of group.clipIds) {
    if (clipId === payload.clipId) continue;
    const split = fallback(next, { clipId, at: payload.at }, createId, partnerRightClipIds[clipId]);
    next = split.content;
    leftIds.push(clipId);
    rightIds.push(split.rightClipId);
  }
  const linkGroups = current.linkGroups.filter((item) => item.id !== group.id);
  if (leftIds.length >= 2) linkGroups.push({ id: group.id, clipIds: leftIds });
  if (rightIds.length >= 2) linkGroups.push({ id: rightGroupId!, clipIds: rightIds });
  return {
    rightClipId: primary.rightClipId,
    partnerRightClipIds,
    rightGroupId,
    content: withLinks({ ...next, revision: current.revision }, next.composition.tracks, linkGroups),
    inverse: restoreInverse(current),
  };
}

export function applyLinkedRemove(
  current: LocalProjectContent,
  payload: { clipId: string },
  fallback: (current: LocalProjectContent, payload: { clipId: string }) => { content: LocalProjectContent; inverse: Record<string, unknown> },
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const group = groupForClip(current, payload.clipId);
  if (!group) return fallback(current, payload);
  let next = current;
  for (const clipId of group.clipIds) {
    next = fallback({ ...next, revision: current.revision }, { clipId }).content;
  }
  const linkGroups = current.linkGroups.filter((item) => item.id !== group.id);
  return {
    content: withLinks({ ...next, revision: current.revision }, next.composition.tracks, linkGroups),
    inverse: restoreInverse(current),
  };
}

export function restoreTimeline(current: LocalProjectContent, payload: unknown): LocalProjectContent {
  if (!payload || typeof payload !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const record = payload as Record<string, unknown>;
  if (!Array.isArray(record.tracks)) throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const tracks = record.tracks.map(parseTrackSnapshot);
  const clipIds = new Set(tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
  const linkGroups = parseLinkGroups(record.linkGroups ?? [], clipIds);
  const restored = {
    ...current,
    revision: current.revision + 1,
    composition: { ...current.composition, tracks },
    linkGroups,
  };
  // Only an edit of the text records what the text was.
  const withText = record.titles === undefined ? restored : withTitles(restored, TextTitles.parse(record.titles));
  return record.markers === undefined ? withText : withMarkers(withText, TimelineMarkers.parse(record.markers));
}

export function syncLinkedClipIds(content: LocalProjectContent): LocalProjectContent {
  const partner = new Map<string, string | null>();
  for (const clip of allClips(content)) partner.set(clip.id, null);
  for (const group of content.linkGroups) {
    for (const clipId of group.clipIds) {
      partner.set(clipId, group.clipIds.find((id) => id !== clipId) ?? null);
    }
  }
  return {
    ...content,
    composition: {
      ...content.composition,
      tracks: content.composition.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) => ({ ...clip, linkedClipId: partner.get(clip.id) ?? null })),
      })),
    },
  };
}

export function withTitles(content: LocalProjectContent, titles: CompositionView['titles']): LocalProjectContent {
  const composition = { ...content.composition };
  // A project without text is stored as it always was, so older versions can still open it.
  if (titles?.length) composition.titles = titles;
  else delete composition.titles;
  return { ...content, composition };
}

export function withMarkers(content: LocalProjectContent, markers: CompositionView['markers']): LocalProjectContent {
  const composition = { ...content.composition };
  if (markers?.length) composition.markers = [...markers].sort((a, b) => a.atSeconds - b.atSeconds);
  else delete composition.markers;
  return { ...content, composition };
}

/** The group is only there when the clip is in one, so projects without groups are stored as they always were. */
export function parseGroup(value: unknown): Pick<ClipView, 'group'> {
  if (value === undefined) return {};
  const parsed = ClipGroup.safeParse(value);
  if (!parsed.success) throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  return { group: parsed.data };
}

export function restoreInverse(current: LocalProjectContent): Record<string, unknown> {
  return {
    type: 'RestoreTimeline',
    payload: {
      tracks: current.composition.tracks,
      linkGroups: current.linkGroups,
    },
  };
}

function snapshotRestore(current: LocalProjectContent, tracks: TrackView[], linkGroups: LocalLinkGroup[]): LocalProjectContent {
  return withLinks(current, tracks, linkGroups);
}

function withTracks(current: LocalProjectContent, tracks: TrackView[]): LocalProjectContent {
  return withLinks(current, tracks, current.linkGroups);
}

export function withLinks(current: LocalProjectContent, tracks: TrackView[], linkGroups: LocalLinkGroup[]): LocalProjectContent {
  return syncLinkedClipIds({
    ...current,
    revision: current.revision + 1,
    composition: { ...current.composition, tracks },
    linkGroups,
  });
}

export function requireTrack(current: LocalProjectContent, trackId: string): TrackView {
  const track = current.composition.tracks.find((item) => item.id === trackId);
  if (!track) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  return track;
}

function defaultTrackName(current: LocalProjectContent, kind: TrackKind): string {
  const count = current.composition.tracks.filter((track) => track.kind === kind).length + 1;
  return kind === 'AUDIO' ? `A${count}` : `V${count}`;
}

function assertRoleMatchesKind(kind: TrackKind, role: TrackRole): void {
  const audio = role === 'PRIMARY_AUDIO' || role === 'MUSIC' || role === 'SFX';
  if (kind === 'AUDIO' && !audio) throw new LocalProjectError('Invalid track identity', 'INVALID_INPUT');
  if (kind === 'VIDEO' && audio) throw new LocalProjectError('Invalid track identity', 'INVALID_INPUT');
}

function parseTrackName(value: unknown): string {
  if (typeof value !== 'string') throw new LocalProjectError('Invalid track name', 'INVALID_INPUT');
  const name = value.trim();
  if (!name || name.length > MAX_TRACK_NAME) throw new LocalProjectError('Invalid track name', 'INVALID_INPUT');
  return name;
}

export function groupForClip(current: LocalProjectContent, clipId: string): LocalLinkGroup | undefined {
  return current.linkGroups.find((group) => group.clipIds.includes(clipId));
}

function allClips(current: LocalProjectContent): ClipView[] {
  return current.composition.tracks.flatMap((track) => track.clips);
}

export function findClip(current: LocalProjectContent, clipId: string): { track: TrackView; clip: ClipView } | null {
  for (const track of current.composition.tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

export function replaceClipInContent(current: LocalProjectContent, clip: ClipView): LocalProjectContent {
  return {
    ...current,
    composition: {
      ...current.composition,
      tracks: current.composition.tracks.map((track) =>
        track.id === clip.trackId ? { ...track, clips: track.clips.map((item) => (item.id === clip.id ? clip : item)) } : track,
      ),
    },
  };
}

function trimLinkedPartner(
  clip: ClipView,
  oldStart: RationalTime,
  oldEnd: RationalTime,
  newStart: RationalTime,
  newEnd: RationalTime,
  slip: RationalTime,
): ClipView {
  let start = clip.start;
  let duration = clip.duration;
  let inPoint = clip.inPoint;
  let outPoint = clip.outPoint;
  const speed = clipSpeed(clip);
  const originalEnd = addRational(clip.start, clip.duration);
  let changed = false;

  if (compareRational(newStart, oldStart) > 0 && overlaps(start, originalEnd, oldStart, newStart)) {
    if (compareRational(clip.start, oldStart) < 0) {
      throw new LocalProjectError('Linked trim would break synchronisation or source boundaries.', 'INVALID_INPUT');
    }
    if (compareRational(start, newStart) < 0) {
      const delta = subtractRational(newStart, start);
      inPoint = addRational(inPoint, toSourceTime(delta, speed));
      duration = subtractRational(originalEnd, newStart);
      start = newStart;
      changed = true;
    }
  } else if (compareRational(newStart, oldStart) < 0 && compareRational(clip.start, oldStart) === 0) {
    const delta = subtractRational(oldStart, newStart);
    start = newStart;
    inPoint = subtractRational(inPoint, toSourceTime(delta, speed));
    duration = addRational(duration, delta);
    changed = true;
  } else if (compareRational(newStart, oldStart) < 0 && compareRational(clip.start, oldStart) < 0 && compareRational(originalEnd, oldStart) > 0) {
    throw new LocalProjectError('Linked trim would break synchronisation or source boundaries.', 'INVALID_INPUT');
  }

  const endAfterHead = addRational(start, duration);
  if (compareRational(newEnd, oldEnd) < 0 && overlaps(start, endAfterHead, newEnd, oldEnd)) {
    if (compareRational(originalEnd, oldEnd) > 0) {
      throw new LocalProjectError('Linked trim would break synchronisation or source boundaries.', 'INVALID_INPUT');
    }
    if (compareRational(start, newEnd) >= 0) {
      throw new LocalProjectError('Linked trim would break synchronisation or source boundaries.', 'INVALID_INPUT');
    }
    if (compareRational(endAfterHead, newEnd) > 0) {
      duration = subtractRational(newEnd, start);
      changed = true;
    }
  } else if (compareRational(newEnd, oldEnd) > 0 && compareRational(originalEnd, oldEnd) === 0) {
    duration = addRational(duration, subtractRational(newEnd, oldEnd));
    changed = true;
  } else if (compareRational(newEnd, oldEnd) > 0 && compareRational(clip.start, oldEnd) < 0 && compareRational(originalEnd, oldEnd) > 0) {
    throw new LocalProjectError('Linked trim would break synchronisation or source boundaries.', 'INVALID_INPUT');
  }

  if (compareRational(slip, ZERO) !== 0) {
    inPoint = addRational(inPoint, toSourceTime(slip, speed));
    changed = true;
  }
  if (!changed) return clip;
  if (outPoint != null || compareRational(slip, ZERO) !== 0 || compareRational(duration, clip.duration) !== 0 || compareRational(inPoint, clip.inPoint) !== 0) {
    outPoint = outPoint == null && compareRational(slip, ZERO) === 0 ? null : sourceEndOf(inPoint, duration, speed);
  }
  return { ...clip, start, duration, inPoint, outPoint, effects: shiftTimed(clip, inPoint) };
}

function overlaps(start: RationalTime, end: RationalTime, rangeStart: RationalTime, rangeEnd: RationalTime): boolean {
  return compareRational(start, rangeEnd) < 0 && compareRational(rangeStart, end) < 0;
}

/** Null for a held frame, which has no end in its source. */
export function sourceEndOf(inPoint: RationalTime, duration: RationalTime, speed: number): RationalTime | null {
  return speed === 0 ? null : addRational(inPoint, toSourceTime(duration, speed));
}

/** The editor sends lengths in small steps, and at another speed the end of the source rarely falls on one. */
const ROUNDING: RationalTime = { numerator: 1, denominator: 5000 };

/** `length` is source time. */
export function assertSourceBounds(
  current: LocalProjectContent,
  assetId: string,
  inPoint: RationalTime,
  length: RationalTime,
  outPoint: RationalTime | null = null,
  message = 'Trim exceeds the source media boundaries.',
): void {
  const asset = current.assets.find((item) => item.id === assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  // Stills can be held for any length, whatever single-frame duration a probe reports for them.
  if (asset.kind === 'IMAGE' || asset.durationSeconds == null || !(asset.durationSeconds > 0)) return;
  const mediaEnd = rationalSeconds(asset.durationSeconds);
  const sourceEnd = outPoint ?? addRational(inPoint, length);
  if (compareRational(inPoint, mediaEnd) > 0 || compareRational(subtractRational(sourceEnd, ROUNDING), mediaEnd) > 0) {
    throw new LocalProjectError(message, 'INVALID_INPUT');
  }
}

function parseTrackSnapshot(value: unknown): TrackView {
  if (!value || typeof value !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if ((record.kind !== 'VIDEO' && record.kind !== 'AUDIO') || typeof record.name !== 'string' || !Array.isArray(record.clips)) {
    throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  }
  return {
    id: assertUuid(record.id, 'Invalid track id'),
    kind: record.kind,
    role: isTrackRole(record.role) ? record.role : record.kind === 'AUDIO' ? 'PRIMARY_AUDIO' : 'PRIMARY_VIDEO',
    name: record.name,
    sortIndex: Number(record.sortIndex),
    muted: Boolean(record.muted),
    locked: Boolean(record.locked),
    clips: record.clips.map(parseClipSnapshot),
  };
}

function parseClipSnapshot(value: unknown): ClipView {
  if (!value || typeof value !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  return {
    id: assertUuid(record.id, 'Invalid clip id'),
    trackId: assertUuid(record.trackId, 'Invalid track id'),
    assetId: assertUuid(record.assetId, 'Invalid asset id'),
    linkedClipId: record.linkedClipId == null ? null : assertUuid(record.linkedClipId, 'Invalid clip id'),
    sortIndex: Number(record.sortIndex),
    start: parseRational(record.start),
    duration: parseRational(record.duration),
    inPoint: parseRational(record.inPoint),
    outPoint: record.outPoint == null ? null : parseRational(record.outPoint),
    label: typeof record.label === 'string' ? record.label : null,
    effects: parseStoredEffects(record.effects),
    ...parseGroup(record.group),
  };
}

function parseRational(value: unknown): RationalTime {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (!Number.isInteger(record.numerator) || !Number.isInteger(record.denominator) || (record.denominator as number) <= 0) {
    throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  }
  return { numerator: record.numerator as number, denominator: record.denominator as number };
}

function assertUuid(value: unknown, message: string): string {
  if (typeof value !== 'string' || !UUID_V4.test(value)) throw new LocalProjectError(message, message.includes('corrupt') ? 'CORRUPT' : 'INVALID_INPUT');
  return value.toLowerCase();
}

function isTrackRole(value: unknown): value is TrackRole {
  return value === 'PRIMARY_VIDEO' || value === 'BROLL' || value === 'PRIMARY_AUDIO' || value === 'MUSIC' || value === 'SFX';
}
