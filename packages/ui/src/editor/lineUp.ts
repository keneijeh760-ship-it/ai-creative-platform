import { clipSpeed, type ClipView, type CompositionView, rationalToSeconds } from '@acp/contracts';
import type { LocalMediaAsset } from '../platform';
import { clipEnd, clipStart, framesPerSecond, planPlayback, trackSpans } from './composition';

/** Files that are tried before giving up. */
const MOST_VIDEOS = 6;

/** Videos on the timeline that a recording may belong to, the nearest first and each file once. */
export function videosFor(composition: CompositionView, assets: readonly LocalMediaAsset[], recording: ClipView): ClipView[] {
  // Faster or slower sound cannot fit.
  if (clipSpeed(recording) !== 1) return [];
  const known = new Map(assets.map((asset) => [asset.id, asset]));
  const apart = (clip: ClipView) => Math.max(0, clipStart(clip) - clipEnd(recording), clipStart(recording) - clipEnd(clip));
  const middle = (clip: ClipView) => Math.abs(clipStart(clip) + clipEnd(clip) - clipStart(recording) - clipEnd(recording));
  const clips = composition.tracks
    .filter((track) => track.kind === 'VIDEO')
    .flatMap((track) => track.clips)
    .filter((clip) => clip.assetId !== recording.assetId && clipSpeed(clip) === 1 && known.get(clip.assetId)?.kind === 'VIDEO' && known.get(clip.assetId)?.bindingStatus === 'available')
    .sort((a, b) => apart(a) - apart(b) || middle(a) - middle(b));
  return clips.filter((clip, i) => clips.findIndex((other) => other.assetId === clip.assetId) === i).slice(0, MOST_VIDEOS);
}

export type LineUpResult =
  | { status: 'none' | 'busy' | 'outside' }
  /** `cover` are clips with the sound of the video that the recording covers from start to end. */
  | { status: 'done'; moved: number; cover: string[] };

export interface Place {
  start: number;
  inPoint: number;
  duration: number;
}

/** Where the recording has to be. A clip starts on a frame, so what is left goes into the part of the file that plays. */
export function placeFor(composition: CompositionView, recording: ClipView, video: ClipView, offset: number): Place | 'busy' | 'outside' {
  const fps = framesPerSecond(composition);
  const inPoint = rationalToSeconds(recording.inPoint);
  const exact = clipStart(video) - rationalToSeconds(video.inPoint) + offset + inPoint;
  const start = Math.max(0, Math.ceil(exact * fps - 1e-4)) / fps;
  const cut = Math.max(0, start - exact);
  const frames = Math.floor((clipEnd(recording) - clipStart(recording) - cut) * fps + 1e-4);
  const end = start + frames / fps;
  if (frames < 1 || end <= clipStart(video) || start >= clipEnd(video)) return 'outside';
  const track = composition.tracks.find((item) => item.clips.some((clip) => clip.id === recording.id))!;
  const spans = trackSpans(track, new Set([recording.id]));
  if (spans.some((span) => span.start < end - 1e-3 && span.end > start + 1e-3)) return 'busy';
  return { start, inPoint: inPoint + cut, duration: frames / fps };
}

/** The clips that still play the sound of the video while the recording plays. */
export function coveredSound(composition: CompositionView, assets: LocalMediaAsset[], videoAssetId: string, { start, duration }: Place): string[] {
  const near = 0.1;
  const from = new Set(composition.tracks.flatMap((track) => track.clips.filter((clip) => clip.assetId === videoAssetId).map((clip) => clip.id)));
  return planPlayback(composition, assets)
    .entries.filter((entry) => entry.hasSound && !entry.track.locked && entry.start >= start - near && entry.end <= start + duration + near)
    .map((entry) => entry.soundOf ?? entry.clip.id)
    .filter((id) => from.has(id));
}
