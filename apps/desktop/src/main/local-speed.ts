import { type ClipEffects, type ClipRetimed, clipSpeed, type ClipView, rationalSeconds, type RationalTime, rationalToSeconds } from '@acp/contracts';
import { keyframeAt, retimedFrames, shownPiece, timeMap } from '@acp/media-local';
import { applyMoveClip, applySplitClip, type LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { ZERO, addRational, compareRational, subtractRational, toSourceTime, toTimelineTime } from './local-rational';
import { applyLinkedMove, applyLinkedSplit, assertSourceBounds, compactEffects, findClip, groupForClip, replaceClipInContent, retimeEffects, sourceEndOf, withLinks } from './local-timeline-ops';

const clipEnd = (clip: ClipView): RationalTime => addRational(clip.start, clip.duration);

function open(content: LocalProjectContent, clipId: string): { clip: ClipView; trackId: string } {
  const found = findClip(content, clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  return { clip: found.clip, trackId: found.track.id };
}

/** Moves every clip of these tracks that starts at `from` or later, with the clips linked to it. */
function moveLater(content: LocalProjectContent, trackIds: ReadonlySet<string>, from: RationalTime, by: RationalTime, except: ReadonlySet<string>): LocalProjectContent {
  if (by.numerator === 0) return content;
  const moved = new Set(except);
  let next = content;
  for (const track of content.composition.tracks) {
    if (!trackIds.has(track.id)) continue;
    for (const clip of track.clips) {
      if (moved.has(clip.id) || compareRational(clip.start, from) < 0) continue;
      for (const id of groupForClip(next, clip.id)?.clipIds ?? [clip.id]) moved.add(id);
      next = applyLinkedMove(next, { clipId: clip.id, start: addRational(clip.start, by) }, applyMoveClip).content;
    }
  }
  return next;
}

/**
 * Plays a clip faster or slower, with the clips it is linked to. The clip gets shorter or longer, and what comes after
 * it on the same tracks moves along, so no gap opens and nothing is covered.
 */
export function applySpeed(content: LocalProjectContent, { clipId, speed }: { clipId: string; speed: number }): LocalProjectContent {
  const ids = groupForClip(content, clipId)?.clipIds ?? [clipId];
  const members = ids.map((id) => open(content, id));
  for (const { clip } of members) {
    if (clipSpeed(clip) === 0) throw new LocalProjectError('A still frame has no speed. Change its length instead.', 'INVALID_INPUT');
    if (content.assets.find((asset) => asset.id === clip.assetId)?.kind === 'IMAGE') throw new LocalProjectError('A picture has no speed. Change its length instead.', 'INVALID_INPUT');
  }
  // The picture stays where it starts. Sound that begins before it keeps its lead in the source.
  const lead = members.find(({ trackId }) => content.composition.tracks.find((track) => track.id === trackId)!.kind === 'VIDEO') ?? members[0]!;
  const anchor = lead.clip.start;
  const change = (length: RationalTime, before: number) => toTimelineTime(toSourceTime(length, before), speed);
  let next = content;
  for (const { clip } of members) {
    const before = clipSpeed(clip);
    const start = addRational(anchor, change(subtractRational(clip.start, anchor), before));
    if (compareRational(start, ZERO) < 0) throw new LocalProjectError('The sound of this clip would start before the timeline. Move the clip later first.', 'INVALID_INPUT');
    const { speed: _speed, ...effects } = retimeEffects(clip.effects, before / speed) ?? {};
    const duration = change(clip.duration, before);
    next = replaceClipInContent(next, {
      ...clip,
      start,
      duration,
      outPoint: clip.outPoint === null ? null : sourceEndOf(clip.inPoint, duration, speed),
      effects: compactEffects(speed === 1 ? effects : { ...effects, speed }),
    });
  }
  const end = clipEnd(lead.clip);
  const by = subtractRational(addRational(anchor, change(lead.clip.duration, clipSpeed(lead.clip))), end);
  return moveLater(next, new Set(members.map(({ trackId }) => trackId)), end, by, new Set(ids));
}

/** The timed parts of effects after the time of the clip has changed. `at` gives the new place of a moment. */
function warpEffects(effects: ClipEffects | null, at: (seconds: number) => number, turned: boolean): ClipEffects {
  // The mask of a cut-out has the times of the old file.
  const { captions, keyframes, audio, speed: _speed, retimed: _retimed, cutout: _cutout, ...rest } = effects ?? {};
  const inOrder = <T extends { at: number }>(items: T[]): T[] =>
    items
      .map((item) => ({ ...item, at: at(item.at) }))
      .sort((a, b) => a.at - b.at)
      .filter((item, i, all) => i === 0 || item.at > all[i - 1]!.at + 1e-4);
  const cues = (captions?.cues ?? [])
    .map((cue) => {
      const { wordStarts, ...words } = cue;
      const [startSeconds, endSeconds] = [at(cue.startSeconds), at(cue.endSeconds)].sort((a, b) => a - b) as [number, number];
      // Words that are said backwards have no times of their own any more.
      return { ...words, startSeconds, endSeconds, ...(wordStarts && !turned ? { wordStarts: wordStarts.map(at) } : {}) };
    })
    .filter((cue) => cue.endSeconds > cue.startSeconds + 0.01)
    .sort((a, b) => a.startSeconds - b.startSeconds);
  // A cleaned sound is part of the copy.
  const { cleanAssetId: _clean, cleanWith: _with, points, ...level } = audio ?? {};
  const sound = { ...level, ...(points ? { points: inOrder(points) } : {}) };
  return {
    ...rest,
    ...(captions && cues.length > 0 ? { captions: { ...captions, cues } } : {}),
    ...(keyframes ? { keyframes: inOrder(keyframes) } : {}),
    ...(Object.keys(sound).length > 0 ? { audio: sound } : {}),
  };
}

const CHANGED = 'The clip was changed in the meantime. Try again.';

/**
 * Puts a copy with a speed of its own in the place of a clip, or with null the file it was made from, at normal speed.
 * Sound that was taken out of the clip comes along. What follows on the same tracks moves along.
 */
export function applyRetimed(content: LocalProjectContent, timing: { clipId: string; copyId: string; retimed: ClipRetimed } | { clipId: string; copyId: null }): LocalProjectContent {
  const refuse = (message: string): never => {
    throw new LocalProjectError(message, 'INVALID_INPUT');
  };
  const { clip: lead } = open(content, timing.clipId);
  const members = (groupForClip(content, lead.id)?.clipIds ?? [lead.id]).map((id) => open(content, id));
  const speed = clipSpeed(lead);
  if (speed === 0) refuse('A still frame has no speed. Change its length instead.');
  const old = lead.effects?.retimed;
  if (timing.copyId === null && !old) refuse('This clip has no speed curve.');
  const close = (a: RationalTime, b: RationalTime) => Math.abs(rationalToSeconds(a) - rationalToSeconds(b)) < 0.05;
  for (const { clip } of members)
    if (clip.assetId !== lead.assetId || clipSpeed(clip) !== speed || !close(clip.start, lead.start) || !close(clip.inPoint, lead.inPoint) || !close(clip.duration, lead.duration))
      refuse('The sound linked to this clip does not start and end with it. Unlink it first.');

  const inPoint = rationalToSeconds(lead.inPoint);
  const piece = shownPiece({ assetId: lead.assetId, inPoint, duration: rationalToSeconds(lead.duration), speed, ...(old ? { retimed: old } : {}) });
  const retimed = timing.copyId === null ? null : timing.retimed;
  if (retimed && (retimed.assetId !== piece.assetId || Math.abs(retimed.fromSeconds - piece.fromSeconds) > 0.002 || Math.abs(retimed.seconds - piece.seconds) > 0.002)) refuse(CHANGED);
  const assetId = timing.copyId ?? piece.assetId;
  const asset = content.assets.find((item) => item.id === assetId);
  if (!asset?.durationSeconds) throw new LocalProjectError('The file this clip was made from is no longer in the project.', 'NOT_FOUND');
  if (retimed && asset.kind !== content.assets.find((item) => item.id === piece.assetId)?.kind) refuse(CHANGED);

  const before = old && timeMap(old);
  const after = retimed && timeMap(retimed);
  const { frameRate } = content.composition;
  const duration: RationalTime = after
    ? divideFrames(retimedFrames(after.seconds, frameRate.numerator / frameRate.denominator), frameRate)
    : rationalSeconds(piece.seconds, 30_000);
  const start = after ? ZERO : rationalSeconds(piece.fromSeconds, 30_000);
  const length = rationalToSeconds(duration);
  const at = (seconds: number) => {
    const inFile = inPoint + seconds * speed;
    const source = before ? before.sourceAt(inFile) : inFile;
    return Math.min(length, Math.max(0, after ? after.copyAt(source) : source - piece.fromSeconds));
  };
  const turned = (old?.backwards ?? false) !== (retimed?.backwards ?? false);
  assertSourceBounds(content, assetId, start, duration);
  let next = content;
  for (const { clip } of members)
    next = replaceClipInContent(next, {
      ...clip,
      assetId,
      start: lead.start,
      duration,
      inPoint: start,
      outPoint: sourceEndOf(start, duration, 1),
      label: asset.fileName,
      effects: compactEffects({ ...warpEffects(clip.effects, at, turned), ...(retimed ? { retimed } : {}) }),
    });
  return moveLater(next, new Set(members.map(({ trackId }) => trackId)), clipEnd(lead), subtractRational(duration, lead.duration), new Set(members.map(({ clip }) => clip.id)));
}

const divideFrames = (frames: number, { numerator, denominator }: RationalTime): RationalTime => addRational(ZERO, { numerator: frames * denominator, denominator: numerator });

/** Room before the end of a file, whose last moment has no frame to show. */
const LAST_FRAME = rationalSeconds(0.05);

/** Holds the frame at a moment of a clip for a while. The rest of the clip, and what follows it, comes later. */
export function applyFreeze(
  content: LocalProjectContent,
  { clipId, freezeAtSeconds, seconds }: { clipId: string; freezeAtSeconds: number; seconds: number },
  createId: () => string,
): LocalProjectContent {
  const { clip, trackId } = open(content, clipId);
  const track = content.composition.tracks.find((item) => item.id === trackId)!;
  const asset = content.assets.find((item) => item.id === clip.assetId);
  if (track.kind !== 'VIDEO' || asset?.kind !== 'VIDEO') throw new LocalProjectError('Only a video clip has a frame to hold.', 'INVALID_INPUT');
  const speed = clipSpeed(clip);
  if (speed === 0) throw new LocalProjectError('This is a held frame already. Drag its edge to make it longer.', 'INVALID_INPUT');
  const at = rationalSeconds(freezeAtSeconds, 30_000);
  const end = clipEnd(clip);
  if (compareRational(at, clip.start) < 0 || compareRational(at, end) > 0) throw new LocalProjectError('Put the playhead on the clip first.', 'INVALID_INPUT');
  const inside = compareRational(at, clip.start) > 0 && compareRational(at, end) < 0;

  let next = inside ? applyLinkedSplit(content, { clipId, at }, createId, applySplitClip).content : content;
  const duration = rationalSeconds(seconds);
  const group = groupForClip(content, clipId)?.clipIds ?? [clipId];
  next = moveLater(next, new Set(group.map((id) => findClip(content, id)!.track.id)), at, duration, new Set());

  let inPoint = addRational(clip.inPoint, toSourceTime(subtractRational(at, clip.start), speed));
  if (asset.durationSeconds) {
    const last = subtractRational(rationalSeconds(asset.durationSeconds), LAST_FRAME);
    if (compareRational(inPoint, last) > 0) inPoint = compareRational(last, ZERO) > 0 ? last : ZERO;
  }
  // The look stays. Sound, words and what belongs to the start or the end of the clip do not.
  const { captions: _captions, audio: _audio, transitionIn: _transition, fadeInSeconds: _in, fadeOutSeconds: _out, motion: _motion, moves: _moves, retimed: _retimed, keyframes, ...look } = clip.effects ?? {};
  const held = keyframes ? keyframeAt(keyframes, freezeAtSeconds - clip.start.numerator / clip.start.denominator) : null;
  const still: ClipView = {
    ...clip,
    id: createId(),
    linkedClipId: null,
    start: at,
    duration,
    inPoint,
    outPoint: null,
    effects: { ...look, ...(held && look.layout ? { layout: { ...look.layout, x: held.x, y: held.y, scale: held.scale, opacity: held.opacity } } : {}), speed: 0 },
  };
  const tracks = next.composition.tracks.map((item) =>
    item.id === trackId
      ? { ...item, clips: [...item.clips, still].sort((a, b) => compareRational(a.start, b.start)).map((one, sortIndex) => ({ ...one, sortIndex })) }
      : item,
  );
  return withLinks(next, tracks, next.linkGroups);
}
