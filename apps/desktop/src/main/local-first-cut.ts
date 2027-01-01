import { type ClipEffects, type LocalCut, rationalToSeconds } from '@acp/contracts';
import { applySetFrame } from './local-frame-shape';
import { applyAddClip, type LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { addRational, compareRational, subtractRational, ZERO } from './local-rational';
import { applyRemoveTimes } from './local-speech-cuts';
import { applyAddTrack, applySetClipEffects } from './local-timeline-ops';

const FADE_OUT_SECONDS = 1.5;
const MAX_REPEATS = 200;

/** Everything of a first cut, worked out before. Any part that does not fit throws, so nothing is ever half done. */
export function applyFirstCut(
  content: LocalProjectContent,
  cut: Extract<LocalCut, { type: 'FirstCut' }>,
  createId: () => string,
  split: (content: LocalProjectContent, clipId: string, times: (typeof cut.splits)[number]['times']) => LocalProjectContent,
): LocalProjectContent {
  let next = content;
  if (cut.place) {
    if (content.composition.tracks.some((track) => track.kind === 'VIDEO' && track.clips.length > 0)) throw new LocalProjectError('The timeline is not empty any more. Try that again.', 'INVALID_INPUT');
    next = applyAddClip(next, { assetId: cut.place.assetId, trackKind: 'VIDEO', trackRole: 'PRIMARY_VIDEO', start: ZERO }, createId, cut.place.clipId).content;
  }
  const mainId = next.composition.tracks.find((track) => track.clips.some((clip) => clip.id === cut.clipIds[0]))?.id;
  if (!mainId) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (cut.shape) next = { ...next, composition: applySetFrame(next, { baseRevision: next.revision, shape: cut.shape, ...(cut.fill ? { framing: 'fill' as const } : {}) }).composition };
  for (const { clipId, times } of cut.splits) next = split(next, clipId, times);
  if (cut.spans.length > 0) next = applyRemoveTimes(next, { type: 'RemoveTimes', clipIds: cut.clipIds, spans: cut.spans }, createId);
  for (const { at, transform, captions } of cut.pieces) {
    const clip = next.composition.tracks
      .find((track) => track.id === mainId)!
      .clips.find((item) => compareRational(item.start, at) <= 0 && compareRational(addRational(item.start, item.duration), at) > 0);
    if (!clip) throw new LocalProjectError('The timeline changed at the same time. Try that again.', 'INVALID_INPUT');
    // A picture that only fills the frame by being larger is zoomed from there, around its own middle: x and y are places in
    // the frame, so any other point would show what is above or below the picture.
    const now = clip.effects?.transform;
    const zoom = transform && (now ? { ...now, scale: Math.min(4, transform.scale * now.scale) } : transform);
    const effects: ClipEffects = { ...clip.effects, ...(zoom ? { transform: zoom } : {}), ...(captions ? { captions } : {}) };
    next = applySetClipEffects(next, { clipId: clip.id, effects }).content;
  }
  return cut.music ? addMusic(next, cut.music, createId) : next;
}

function addMusic(content: LocalProjectContent, music: NonNullable<Extract<LocalCut, { type: 'FirstCut' }>['music']>, createId: () => string): LocalProjectContent {
  const seconds = content.assets.find((asset) => asset.id === music.assetId)?.durationSeconds;
  if (!seconds) throw new LocalProjectError('That music is not in this project.', 'NOT_FOUND');
  const free = content.composition.tracks.find((track) => track.kind === 'AUDIO' && track.role === 'MUSIC' && track.name !== 'Voiceover' && track.clips.length === 0 && !track.locked && !track.muted);
  const added = free ? { content, trackId: free.id } : applyAddTrack(content, { kind: 'AUDIO', role: 'MUSIC', name: 'Music' }, createId);
  let next = added.content;
  const whole = { numerator: Math.floor(seconds * 1000), denominator: 1000 };
  const audio = { gainDb: music.gainDb, duckUnderVoiceDb: music.duckUnderVoiceDb };
  let start = ZERO;
  let inPoint = music.from && compareRational(music.from, whole) < 0 ? music.from : ZERO;
  for (let i = 0; i < MAX_REPEATS && compareRational(start, music.end) < 0; i++) {
    const left = subtractRational(music.end, start);
    const rest = subtractRational(whole, inPoint);
    const last = compareRational(left, rest) <= 0;
    const duration = last ? left : rest;
    const fade = last ? Math.min(FADE_OUT_SECONDS, rationalToSeconds(duration) / 2) : 0;
    next = applyAddClip(
      next,
      { assetId: music.assetId, trackKind: 'AUDIO', trackId: added.trackId, start, inPoint, outPoint: addRational(inPoint, duration), effects: { audio: { ...audio, ...(fade > 0 ? { fadeOutSeconds: fade } : {}) } } },
      createId,
    ).content;
    start = addRational(start, duration);
    inPoint = ZERO;
  }
  return next;
}
