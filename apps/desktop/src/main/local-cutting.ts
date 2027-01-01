import { type ClipEffects, type ClipView, clipSpeed, type CopiedClip, LocalCut, rationalSeconds, type RationalTime, rationalToSeconds, type TrackView } from '@acp/contracts';
import { backgroundFile } from '@acp/media-local';
import { applyAddSound, DETACHED_PICTURE_GAIN_DB } from './local-edit-batch';
import { applyFirstCut } from './local-first-cut';
import { applySetFrame } from './local-frame-shape';
import { applyMoveClip, applyRemoveClip, applySplitClip, type LocalLinkGroup, type LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { ZERO, addRational, compareRational, subtractRational, toSourceTime, toTimelineTime } from './local-rational';
import { applyRemoveTimes } from './local-speech-cuts';
import { applyAddTrack, applyLinkedMove, applySetClipEffects, assertSourceBounds, compactEffects, findClip, replaceClipInContent, sourceEndOf, splitTimed, withLinks, withMarkers, withTitles } from './local-timeline-ops';

/** Clips closer than this touch: times from the editor are rounded to its own small steps. */
const TOUCH = 0.001;

const startOf = (clip: ClipView) => rationalToSeconds(clip.start);
const endOf = (clip: ClipView) => rationalToSeconds(clip.start) + rationalToSeconds(clip.duration);
const endTime = (clip: Pick<ClipView, 'start' | 'duration'>) => addRational(clip.start, clip.duration);
const later = (a: RationalTime, b: RationalTime) => (compareRational(a, b) >= 0 ? a : b);
const earlier = (a: RationalTime, b: RationalTime) => (compareRational(a, b) <= 0 ? a : b);
const refuse = (message: string): never => {
  throw new LocalProjectError(message, 'INVALID_INPUT');
};

type Found = { clip: ClipView; track: TrackView };

export function parseCut(value: unknown): LocalCut {
  const parsed = LocalCut.safeParse(value);
  return parsed.success ? parsed.data : refuse('That edit is not possible.');
}

export function applyCut(content: LocalProjectContent, cut: LocalCut, createId: () => string): LocalProjectContent {
  switch (cut.type) {
    case 'Remove':
      return remove(content, cut.clipIds, cut.closeGap);
    case 'Paste':
      return paste(content, cut.clips, cut.at, createId);
    case 'Duplicate':
      return duplicate(content, cut.clipIds, createId);
    case 'Replace':
      return replace(content, cut.clipId, cut.assetId);
    case 'SplitAll':
      return splitAll(content, cut.at, createId);
    case 'SplitAt':
      return splitAt(content, cut.clipId, cut.times, createId);
    case 'DetachSound':
      return cut.clipIds.reduce((now, id) => detachSound(now, id, createId), content);
    case 'Group':
      return group(content, cut.clipIds, cut.name, createId);
    case 'RemoveTimes':
      return applyRemoveTimes(content, cut, createId);
    case 'FirstCut':
      return applyFirstCut(content, cut, createId, (now, clipId, times) => splitAt(now, clipId, times, createId));
    case 'Recap':
      return recap(content, cut, createId);
    case 'Style':
      return dress(content, cut, createId);
    case 'Move':
      return cut.moves.reduce((now, move) => (move.start.numerator < 0 ? refuse('Invalid timeline position') : applyLinkedMove(now, move, applyMoveClip).content), content);
  }
}

/** These clips and the clips linked to them. All of them must be there, and none on a locked track. */
function open(content: LocalProjectContent, clipIds: readonly string[]): Map<string, Found> {
  const found = new Map<string, Found>();
  const all = new Map(content.composition.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, { clip, track }] as const)));
  const links = new Map(content.linkGroups.flatMap((item) => item.clipIds.map((id) => [id, item.clipIds] as const)));
  for (const wanted of clipIds) {
    for (const id of links.get(wanted) ?? [wanted]) {
      const item = all.get(id);
      if (!item) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
      if (item.track.locked) refuse('That track is locked');
      found.set(id, item);
    }
  }
  return found;
}

const inOrder = (track: TrackView): TrackView => ({
  ...track,
  clips: [...track.clips].sort((a, b) => compareRational(a.start, b.start) || a.sortIndex - b.sortIndex).map((clip, sortIndex) => ({ ...clip, sortIndex })),
});

/**
 * Moves everything that starts at `from` or later by the same time, on these tracks or, with null, on all of them. Text
 * and markers belong to all tracks. Linked clips stay in step. Moving up stops where a clip would cover another one, so a
 * track with something in the way keeps part of its gap.
 */
function slide(content: LocalProjectContent, from: RationalTime, by: RationalTime, trackIds: ReadonlySet<string> | null): LocalProjectContent {
  if (by.numerator === 0) return content;
  const edge = rationalToSeconds(from) - TOUCH;
  const home = new Map(content.composition.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, track] as const)));
  const movers = new Set(content.composition.tracks.filter((track) => !track.locked && (!trackIds || trackIds.has(track.id))).flatMap((track) => track.clips.filter((clip) => startOf(clip) >= edge).map((clip) => clip.id)));
  for (const { clipIds } of content.linkGroups) {
    if (!clipIds.some((id) => movers.has(id))) continue;
    if (clipIds.some((id) => home.get(id)!.locked)) {
      const needed = clipIds.some((id) => movers.has(id) && (trackIds ? trackIds.has(home.get(id)!.id) : home.get(id)!.role === 'PRIMARY_VIDEO'));
      if (needed) refuse('A clip that has to move is linked to a locked track. Unlock that track first.');
      for (const id of clipIds) movers.delete(id);
    } else for (const id of clipIds) movers.add(id);
  }

  // How far each track can go. Tracks that share linked clips go equally far.
  const reach = new Map<string, RationalTime>();
  for (const track of content.composition.tracks) {
    const moving = track.clips.filter((clip) => movers.has(clip.id));
    if (moving.length === 0) continue;
    let most = by;
    if (by.numerator < 0) {
      for (const clip of moving) {
        most = later(most, subtractRational(ZERO, clip.start));
        for (const other of track.clips) {
          if (movers.has(other.id) || endOf(other) > startOf(clip) + TOUCH) continue;
          most = later(most, earlier(ZERO, subtractRational(endTime(other), clip.start)));
        }
      }
    }
    reach.set(track.id, most);
  }
  const ties = content.linkGroups.filter(({ clipIds }) => movers.has(clipIds[0]!)).map(({ clipIds }) => clipIds.map((id) => home.get(id)!.id));
  for (let changed = by.numerator < 0; changed; ) {
    changed = false;
    for (const tied of ties) {
      const least = tied.map((id) => reach.get(id)!).reduce(later);
      for (const id of tied) {
        if (compareRational(reach.get(id)!, least) === 0) continue;
        reach.set(id, least);
        changed = true;
      }
    }
  }
  const tracks = content.composition.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => (movers.has(clip.id) ? { ...clip, start: addRational(clip.start, reach.get(track.id)!) } : clip)),
  }));
  let next = withLinks(content, tracks, content.linkGroups);
  if (trackIds) return next;
  const main = content.composition.tracks.filter((track) => track.role === 'PRIMARY_VIDEO').flatMap((track) => reach.get(track.id) ?? []);
  const shift = rationalToSeconds(main.reduce(later, by));
  const { titles, markers } = content.composition;
  const moved = (at: number) => (at >= edge ? Math.max(0, at + shift) : at);
  if (titles) next = withTitles(next, titles.map((title) => ({ ...title, startSeconds: moved(title.startSeconds) })));
  // A marker on what was taken out goes to the cut.
  if (markers) next = withMarkers(next, markers.map((marker) => ({ ...marker, atSeconds: marker.atSeconds < edge && shift < 0 ? Math.min(marker.atSeconds, Math.max(0, edge + TOUCH + shift)) : moved(marker.atSeconds) })));
  return next;
}

/** Stretches of time these clips take, joined where they touch. */
function spans(clips: ClipView[]): { start: RationalTime; end: RationalTime }[] {
  const joined: { start: RationalTime; end: RationalTime }[] = [];
  for (const clip of [...clips].sort((a, b) => compareRational(a.start, b.start))) {
    const last = joined.at(-1);
    if (last && startOf(clip) <= rationalToSeconds(last.end) + TOUCH) last.end = later(last.end, endTime(clip));
    else joined.push({ start: clip.start, end: endTime(clip) });
  }
  return joined;
}

function remove(content: LocalProjectContent, clipIds: string[], closeGap: boolean): LocalProjectContent {
  const gone = open(content, clipIds);
  let next = content;
  for (const id of gone.keys()) next = applyRemoveClip(next, { clipId: id }).content;
  next = withLinks(next, next.composition.tracks, content.linkGroups.filter((item) => !item.clipIds.some((id) => gone.has(id))));
  if (!closeGap) return next;
  const removed = [...gone.values()];
  const close = (items: Found[], trackIds: ReadonlySet<string> | null) => {
    for (const { start, end } of spans(items.map((item) => item.clip)).reverse()) next = slide(next, end, subtractRational(start, end), trackIds);
  };
  // The main track sets the time of the whole video. A gap on any other track is a matter of that track.
  const main = removed.filter((item) => item.track.role === 'PRIMARY_VIDEO');
  if (main.length > 0) close(main, null);
  else for (const id of new Set(removed.map((item) => item.track.id))) close(removed.filter((item) => item.track.id === id), new Set([id]));
  return next;
}

/** Puts copies on the timeline: on their own track where there is room, else on another one, else on a new one. */
function place(content: LocalProjectContent, copies: CopiedClip[], createId: () => string): LocalProjectContent {
  const linkIds = new Map<string, string[]>();
  const groupIds = new Map<string, string>();
  let next = content;
  for (const wish of new Set(copies.map((copy) => copy.trackId))) {
    const mine = copies.filter((copy) => copy.trackId === wish);
    const kind = mine[0]!.trackKind;
    const free = (track: TrackView) =>
      track.kind === kind &&
      !track.locked &&
      track.clips.every((clip) => mine.every((copy) => rationalToSeconds(endTime(copy)) <= startOf(clip) + TOUCH || rationalToSeconds(copy.start) >= endOf(clip) - TOUCH));
    const own = next.composition.tracks.find((track) => track.id === wish);
    const others = [...next.composition.tracks].sort((a, b) => a.sortIndex - b.sortIndex);
    // A picture below its own track would be hidden by what is there.
    let target = own && free(own) ? own : others.find((track) => free(track) && !track.muted && (kind === 'AUDIO' || !own || track.sortIndex > own.sortIndex));
    if (!target) {
      const role = own && own.role !== 'PRIMARY_VIDEO' && own.role !== 'PRIMARY_AUDIO' ? { role: own.role } : {};
      const added = applyAddTrack(next, { kind, ...role }, createId);
      next = added.content;
      target = next.composition.tracks.find((track) => track.id === added.trackId)!;
    }
    const clips = mine.map((copy, i): ClipView => {
      const asset = next.assets.find((item) => item.id === copy.assetId);
      if (!asset) throw new LocalProjectError('The file of a copied clip is not in this project.', 'NOT_FOUND');
      if (asset.kind === (kind === 'AUDIO' ? 'IMAGE' : 'AUDIO')) refuse('That clip cannot go on this kind of track.');
      if (copy.start.numerator < 0 || copy.duration.numerator <= 0 || copy.inPoint.numerator < 0) refuse('Invalid timeline position');
      assertSourceBounds(next, asset.id, copy.inPoint, toSourceTime(copy.duration, clipSpeed(copy)));
      const { transitionIn, ...rest } = copy.effects ?? {};
      const effects: ClipEffects = { ...rest };
      // A transition is between two clips, so it only comes along with the clip before.
      if (transitionIn && mine.some((other) => other !== copy && Math.abs(rationalToSeconds(endTime(other)) - rationalToSeconds(copy.start)) < TOUCH)) effects.transitionIn = transitionIn;
      if (effects.audio?.cleanAssetId && !next.assets.some((item) => item.id === effects.audio!.cleanAssetId)) {
        const { cleanAssetId: _gone, ...audio } = effects.audio;
        effects.audio = audio;
      }
      const around = backgroundFile(effects);
      if (around && !next.assets.some((item) => item.id === around)) delete effects.background;
      if (effects.cutout && !next.assets.some((item) => item.id === effects.cutout!.maskAssetId)) delete effects.cutout;
      const id = createId();
      if (copy.linkId) linkIds.set(copy.linkId, [...(linkIds.get(copy.linkId) ?? []), id]);
      if (copy.group && !groupIds.has(copy.group.id)) groupIds.set(copy.group.id, createId());
      return {
        id,
        trackId: target.id,
        assetId: copy.assetId,
        linkedClipId: null,
        sortIndex: target.clips.length + i,
        start: copy.start,
        duration: copy.duration,
        inPoint: copy.inPoint,
        outPoint: copy.outPoint && sourceEndOf(copy.inPoint, copy.duration, clipSpeed(copy)),
        label: copy.label,
        effects: compactEffects(effects),
        ...(copy.group ? { group: { id: groupIds.get(copy.group.id)!, name: copy.group.name } } : {}),
      };
    });
    const tracks = next.composition.tracks.map((track) => (track.id === target.id ? inOrder({ ...track, clips: [...track.clips, ...clips] }) : track));
    next = withLinks(next, tracks, next.linkGroups);
  }
  const added: LocalLinkGroup[] = [...linkIds.values()].filter((ids) => ids.length > 1).map((ids) => ({ id: createId(), clipIds: ids }));
  return tidyGroups(withLinks(next, next.composition.tracks, [...next.linkGroups, ...added]));
}

const FLASH = { id: 'dip_white', seconds: 0.1 };

function recap(content: LocalProjectContent, cut: Extract<LocalCut, { type: 'Recap' }>, createId: () => string): LocalProjectContent {
  const on = (role: TrackView['role']) => content.composition.tracks.find((track) => track.role === role) ?? refuse('This project has no main tracks.');
  const [picture, sound] = [on('PRIMARY_VIDEO'), on('PRIMARY_AUDIO')];
  if (picture.clips.length > 0 || sound.clips.length > 0) refuse('The timeline is not empty.');
  const framed = cut.shape ? { ...content, composition: applySetFrame(content, { baseRevision: content.revision, shape: cut.shape }).composition } : content;
  const still = new Set(content.assets.filter((asset) => asset.kind === 'IMAGE').map((asset) => asset.id));
  const copy = (track: TrackView, piece: { assetId: string; start: RationalTime; inPoint: RationalTime; duration: RationalTime }, effects: ClipEffects | null): CopiedClip => ({
    trackId: track.id,
    trackKind: track.kind,
    assetId: piece.assetId,
    start: piece.start,
    duration: piece.duration,
    inPoint: piece.inPoint,
    outPoint: still.has(piece.assetId) ? null : addRational(piece.inPoint, piece.duration),
    label: content.assets.find((asset) => asset.id === piece.assetId)?.fileName ?? null,
    effects,
  });
  const clips = cut.pieces.map((piece) =>
    copy(picture, piece, piece.silent || piece.flash ? { ...(piece.silent ? { audio: { gainDb: DETACHED_PICTURE_GAIN_DB } } : {}), ...(piece.flash ? { transitionIn: FLASH } : {}) } : null),
  );
  if (cut.voice) clips.push(copy(sound, { assetId: cut.voice.assetId, start: ZERO, inPoint: ZERO, duration: cut.voice.duration }, null));
  const built = place(framed, clips, createId);
  return cut.titles.length > 0 ? withTitles(built, [...(built.composition.titles ?? []), ...cut.titles]) : built;
}

function dress(content: LocalProjectContent, cut: Extract<LocalCut, { type: 'Style' }>, createId: () => string): LocalProjectContent {
  const framed = cut.shape ? { ...content, composition: applySetFrame(content, { baseRevision: content.revision, shape: cut.shape }).composition } : content;
  let next = cut.splits.reduce((now, { clipId, times }) => splitAt(now, clipId, times, createId), framed);
  for (const { at, ...added } of cut.pieces) {
    const clip = next.composition.tracks.find((track) => track.id === cut.trackId)?.clips.find((item) => compareRational(item.start, at) <= 0 && compareRational(endTime(item), at) > 0);
    if (!clip) return refuse('The timeline changed at the same time. Try that again.');
    next = applySetClipEffects(next, { clipId: clip.id, effects: compactEffects({ ...clip.effects, ...added }) }).content;
  }
  return cut.sounds.reduce((now, { gainDb, ...sound }) => applyAddSound(now, sound, createId, gainDb), next);
}

function paste(content: LocalProjectContent, clips: CopiedClip[], at: RationalTime, createId: () => string): LocalProjectContent {
  if (at.numerator < 0) refuse('Invalid timeline position');
  const by = subtractRational(at, clips.map((copy) => copy.start).reduce(earlier));
  return place(content, clips.map((copy) => ({ ...copy, start: addRational(copy.start, by) })), createId);
}

function duplicate(content: LocalProjectContent, clipIds: string[], createId: () => string): LocalProjectContent {
  const from = open(content, clipIds);
  const items = [...from.values()];
  const end = items.map(({ clip }) => endTime(clip)).reduce(later);
  const by = subtractRational(end, items.map(({ clip }) => clip.start).reduce(earlier));
  const links = new Map(content.linkGroups.flatMap((item) => item.clipIds.map((id) => [id, item.id] as const)));
  const copies = items.map(({ clip, track }): CopiedClip => {
    const linkId = links.get(clip.id);
    const { id: _id, linkedClipId: _linked, sortIndex: _index, ...rest } = clip;
    return { ...rest, trackKind: track.kind, start: addRational(clip.start, by), ...(linkId ? { linkId } : {}) };
  });
  let next = content;
  // On the main track the video gets longer. Elsewhere nothing moves, and a copy without room goes to another track.
  if (items.some(({ track }) => track.role === 'PRIMARY_VIDEO')) {
    let need = ZERO;
    for (const track of content.composition.tracks) {
      const last = copies.filter((copy) => copy.trackId === track.id).map(endTime);
      const first = track.clips.filter((clip) => startOf(clip) >= rationalToSeconds(end) - TOUCH).map((clip) => clip.start);
      if (last.length > 0 && first.length > 0) need = later(need, subtractRational(last.reduce(later), first.reduce(earlier)));
    }
    next = slide(content, end, need, null);
  }
  return place(next, copies, createId);
}

/**
 * Plays another file in the place of a clip. The look, the place and the length stay. A file that is too short makes the
 * clip end earlier, and nothing else moves. Captions and cleaned sound belong to the old file and go.
 */
function replace(content: LocalProjectContent, clipId: string, assetId: string): LocalProjectContent {
  const members = open(content, [clipId]);
  const { clip, track } = members.get(clipId)!;
  const asset = content.assets.find((item) => item.id === assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  if ((asset.kind === 'AUDIO') !== (track.kind === 'AUDIO')) refuse(track.kind === 'AUDIO' ? 'Choose a sound file for this clip.' : 'Choose a video or a picture for this clip.');
  if (asset.kind !== 'IMAGE' && !(asset.durationSeconds && asset.durationSeconds > 0)) refuse('The length of that file is not known.');

  const swap = (old: ClipView, start: RationalTime, inPoint: RationalTime): ClipView => {
    const { captions: _captions, speed: before, retimed: _retimed, cutout: _cutout, ...look } = old.effects ?? {};
    const effects: ClipEffects = { ...look, ...(before !== undefined && asset.kind !== 'IMAGE' ? { speed: before } : {}) };
    if (effects.audio) {
      const { cleanAssetId: _clean, cleanWith: _with, points: _points, ...audio } = effects.audio;
      if (Object.keys(audio).length > 0) effects.audio = audio;
      else delete effects.audio;
    }
    const speed = clipSpeed({ effects });
    let duration = subtractRational(endTime(old), start);
    if (asset.kind !== 'IMAGE' && speed !== 0) duration = earlier(duration, toTimelineTime(subtractRational(rationalSeconds(asset.durationSeconds!), inPoint), speed));
    if (duration.numerator <= 0) refuse('That file is too short for this clip.');
    return {
      ...old,
      assetId,
      start,
      duration,
      inPoint,
      outPoint: asset.kind === 'IMAGE' ? null : sourceEndOf(inPoint, duration, speed),
      label: asset.fileName,
      effects: compactEffects(compareRational(duration, old.duration) < 0 && effects.keyframes ? (splitTimed(effects, duration).left ?? {}) : effects),
    };
  };
  const main = swap(clip, clip.start, ZERO);
  let next = replaceClipInContent(content, main);
  // Sound that was taken out of the old video is taken from the new one too, with the same head start or delay.
  if (track.kind === 'VIDEO' && asset.kind === 'VIDEO') {
    for (const { clip: sound, track: home } of members.values()) {
      if (home.kind !== 'AUDIO' || sound.assetId !== clip.assetId || clipSpeed(sound) === 0) continue;
      const start = later(sound.start, clip.start);
      next = replaceClipInContent(next, swap(sound, start, toSourceTime(subtractRational(start, clip.start), clipSpeed(sound))));
    }
  }
  return next;
}

/** Cuts every clip under this moment. Linked clips stay linked on each side of the cut. */
function splitAll(content: LocalProjectContent, at: RationalTime, createId: () => string): LocalProjectContent {
  const { frameRate } = content.composition;
  const sliver = frameRate.denominator / frameRate.numerator / 2;
  const moment = rationalToSeconds(at);
  const under = content.composition.tracks.flatMap((track) => track.clips.filter((clip) => moment > startOf(clip) + sliver && moment < endOf(clip) - sliver).map((clip) => ({ clip, track })));
  const stuck = new Set(under.filter((item) => item.track.locked).map((item) => item.clip.id));
  const held = new Set(content.linkGroups.filter((item) => item.clipIds.some((id) => stuck.has(id))).flatMap((item) => item.clipIds));
  const cut = under.filter((item) => !stuck.has(item.clip.id) && !held.has(item.clip.id));
  if (cut.length === 0) return refuse('Move the playhead onto a clip first.');
  return splitThese(content, cut.map((item) => item.clip), at, createId);
}

/** From the last moment to the first, so that the clip keeps its id and only the part before the next cut is left of it. */
function splitAt(content: LocalProjectContent, clipId: string, times: readonly RationalTime[], createId: () => string): LocalProjectContent {
  const { frameRate } = content.composition;
  const sliver = frameRate.denominator / frameRate.numerator / 2;
  const members = [...open(content, [clipId]).keys()];
  const next = [...times]
    .sort((a, b) => rationalToSeconds(b) - rationalToSeconds(a))
    .reduce((now, at) => {
      const moment = rationalToSeconds(at);
      const under = now.composition.tracks.flatMap((track) => track.clips).filter((clip) => members.includes(clip.id) && moment > startOf(clip) + sliver && moment < endOf(clip) - sliver);
      return under.length > 0 ? splitThese(now, under, at, createId) : now;
    }, content);
  return next === content ? refuse('Those moments are not inside the clip.') : next;
}

/** Splits these clips at one moment. What is linked stays linked on each side. */
function splitThese(content: LocalProjectContent, clips: readonly ClipView[], at: RationalTime, createId: () => string): LocalProjectContent {
  const moment = rationalToSeconds(at);
  const all = new Map(content.composition.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const)));
  const right = new Map<string, string>();
  let next = content;
  for (const clip of clips) {
    const split = applySplitClip(next, { clipId: clip.id, at }, createId);
    next = split.content;
    right.set(clip.id, split.rightClipId);
  }
  const linkGroups = content.linkGroups.flatMap((item): LocalLinkGroup[] => {
    if (!item.clipIds.some((id) => right.has(id))) return [item];
    const isLater = (id: string) => startOf(all.get(id)!) + endOf(all.get(id)!) > moment * 2;
    const before = item.clipIds.filter((id) => right.has(id) || !isLater(id));
    const after = item.clipIds.flatMap((id) => right.get(id) ?? (isLater(id) ? [id] : []));
    return [
      { id: item.id, clipIds: before },
      { id: createId(), clipIds: after },
    ].filter((side) => side.clipIds.length > 1);
  });
  return withLinks(next, next.composition.tracks, linkGroups);
}

/** Puts the sound of a video on an audio track, linked to the picture, which goes quiet. */
function detachSound(content: LocalProjectContent, clipId: string, createId: () => string): LocalProjectContent {
  const members = open(content, [clipId]);
  const { clip, track } = members.get(clipId)!;
  const asset = content.assets.find((item) => item.id === clip.assetId);
  if (track.kind !== 'VIDEO' || asset?.kind !== 'VIDEO' || clipSpeed(clip) === 0) refuse('Only a video has sound to take out.');
  if (members.size > 1) refuse('This clip is linked to its sound already.');
  const free = (item: TrackView) => item.kind === 'AUDIO' && !item.locked && !item.muted && item.clips.every((other) => endOf(other) <= startOf(clip) + TOUCH || startOf(other) >= endOf(clip) - TOUCH);
  let next = content;
  let target = [...content.composition.tracks].sort((a, b) => Number(b.role === 'PRIMARY_AUDIO') - Number(a.role === 'PRIMARY_AUDIO') || a.sortIndex - b.sortIndex).find(free);
  if (!target) {
    const added = applyAddTrack(content, { kind: 'AUDIO', name: 'Sound from video' }, createId);
    next = added.content;
    target = next.composition.tracks.find((item) => item.id === added.trackId)!;
  }
  const { audio, speed, retimed } = clip.effects ?? {};
  const sound: ClipView = {
    ...clip,
    id: createId(),
    trackId: target.id,
    sortIndex: target.clips.length,
    effects: compactEffects({ ...(audio ? { audio } : {}), ...(speed !== undefined ? { speed } : {}), ...(retimed ? { retimed } : {}) }),
  };
  next = replaceClipInContent(next, { ...clip, effects: { ...clip.effects, audio: { gainDb: DETACHED_PICTURE_GAIN_DB } } });
  const tracks = next.composition.tracks.map((item) => (item.id === target.id ? inOrder({ ...item, clips: [...item.clips, sound] }) : item));
  return withLinks(next, tracks, [...next.linkGroups, { id: createId(), clipIds: [clip.id, sound.id] }]);
}

function group(content: LocalProjectContent, clipIds: string[], name: string | null, createId: () => string): LocalProjectContent {
  const links = new Map(content.linkGroups.flatMap((item) => item.clipIds.map((id) => [id, item.clipIds] as const)));
  const ids = new Set(clipIds.flatMap((id) => (findClip(content, id) ? (links.get(id) ?? [id]) : [])));
  if (name !== null && ids.size < 2) refuse('Select at least two clips to group.');
  const made = name === null ? null : { id: createId(), name };
  const tracks = content.composition.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (!ids.has(clip.id)) return clip;
      const { group: _before, ...rest } = clip;
      return made ? { ...rest, group: made } : rest;
    }),
  }));
  return tidyGroups(withLinks(content, tracks, content.linkGroups));
}

/** A clip alone in its group is in no group. */
function tidyGroups(content: LocalProjectContent): LocalProjectContent {
  const count = new Map<string, number>();
  for (const track of content.composition.tracks) for (const clip of track.clips) if (clip.group) count.set(clip.group.id, (count.get(clip.group.id) ?? 0) + 1);
  if (![...count.values()].includes(1)) return content;
  const tracks = content.composition.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip) => {
      if (!clip.group || count.get(clip.group.id) !== 1) return clip;
      const { group: _alone, ...rest } = clip;
      return rest;
    }),
  }));
  return withLinks(content, tracks, content.linkGroups);
}
