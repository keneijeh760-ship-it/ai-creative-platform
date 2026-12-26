import type { SceneName } from './scenes';

/** One clip of the demo. Times are seconds. `offset` is where in its footage the clip begins. */
export interface Clip {
  id: number;
  scene: SceneName;
  start: number;
  length: number;
  offset: number;
}

export const TOTAL = 16;
/** Each piece of demo footage lasts this long, so trims stop at its ends as they do in the editor. */
export const FOOTAGE = 8;
const SHORTEST = 0.4;

export const OPENING: Clip[] = [
  { id: 1, scene: 'lagoon', start: 0, length: 4.6, offset: 1.2 },
  { id: 2, scene: 'market', start: 4.6, length: 3.4, offset: 1 },
  { id: 3, scene: 'pitch', start: 8, length: 4, offset: 0 },
  { id: 4, scene: 'night', start: 12, length: 4, offset: 1 },
];

export const clipAt = (clips: Clip[], time: number): Clip | undefined => clips.find((clip) => time >= clip.start && time < clip.start + clip.length);

/** Null when the cut would leave a sliver, or there is nothing under the playhead. */
export function split(clips: Clip[], time: number): Clip[] | null {
  const clip = clipAt(clips, time);
  if (!clip) return null;
  const left = time - clip.start;
  if (left < SHORTEST || clip.length - left < SHORTEST) return null;
  const id = Math.max(...clips.map((item) => item.id)) + 1;
  return clips.flatMap((item) =>
    item === clip ? [{ ...clip, length: left }, { ...clip, id, start: time, length: clip.length - left, offset: clip.offset + left }] : [item],
  );
}

/** Moves one edge to `time`, no further than the footage, the neighbour or the shortest useful clip allows. */
export function trim(clips: Clip[], id: number, edge: 'start' | 'end', time: number): Clip[] {
  const clip = clips.find((item) => item.id === id);
  if (!clip) return clips;
  const end = clip.start + clip.length;
  const others = clips.filter((item) => item.id !== id);
  if (edge === 'start') {
    const from = Math.max(clip.start - clip.offset, ...others.map((item) => item.start + item.length).filter((other) => other <= clip.start + 1e-6), 0);
    const start = Math.min(Math.max(time, from), end - SHORTEST);
    return clips.map((item) => (item === clip ? { ...clip, start, length: end - start, offset: clip.offset + start - clip.start } : item));
  }
  const to = Math.min(clip.start + FOOTAGE - clip.offset, ...others.map((item) => item.start).filter((other) => other >= end - 1e-6), TOTAL);
  const next = Math.max(Math.min(time, to), clip.start + SHORTEST);
  return clips.map((item) => (item === clip ? { ...clip, length: next - clip.start } : item));
}
