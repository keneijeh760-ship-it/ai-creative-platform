/** How the volume of a clip changes over time. The preview and both exports use this, so all three sound the same. */

export interface VolumePoint {
  /** Seconds since the start of the clip. */
  at: number;
  /** On top of the volume of the clip. */
  db: number;
}
export interface Stretch {
  start: number;
  end: number;
}
interface Range {
  startSeconds: number;
  endSeconds: number;
}

export const MAX_VOLUME_POINTS = 200;
/** The same range as the volume of a clip. */
export const LEAST_POINT_DB = -40;
export const MOST_POINT_DB = 12;

/** Straight lines between the points, and level before the first and after the last. */
export function pointsDb(points: readonly VolumePoint[] | undefined, at: number): number {
  if (!points?.length) return 0;
  const next = points.findIndex((point) => point.at > at);
  if (next === 0) return points[0]!.db;
  if (next < 0) return points[points.length - 1]!.db;
  const [a, b] = [points[next - 1]!, points[next]!];
  return a.db + ((b.db - a.db) * (at - a.at)) / (b.at - a.at);
}

/** The points on both sides of a cut. One at the cut itself keeps the volume where it was. */
export function splitPoints(points: readonly VolumePoint[] | undefined, at: number): { left: VolumePoint[]; right: VolumePoint[] } {
  if (!points?.length) return { left: [], right: [] };
  const db = pointsDb(points, at);
  return {
    left: [...points.filter((point) => point.at < at).slice(0, MAX_VOLUME_POINTS - 1), { at, db }],
    right: [{ at: 0, db }, ...points.filter((point) => point.at > at).map((point) => ({ at: point.at - at, db: point.db }))].slice(0, MAX_VOLUME_POINTS),
  };
}

/** Quieter than this counts as a pause. Lower for a quiet recording, or all of it would. `peak` is its loudest moment, 0 to 1. */
export function quietLevel(peak: number): number {
  return Math.round(Math.max(-60, Math.min(-30, 20 * Math.log10(Math.max(peak, 1e-6)) - 22)));
}

/** A cough or a bump is shorter. */
const SHORTEST_SPEECH = 0.25;
/** Music does not come back up in a pause that is shorter. */
const BRIDGE = 1;
const DOWN_SECONDS = 0.3;
const UP_SECONDS = 0.7;

/** When somebody speaks on the timeline, from the pauses in each file. */
export function speechWindows(clips: readonly { start: number; end: number; inPoint: number; speed: number; pauses: readonly Range[] }[]): Stretch[] {
  const spoken = clips.flatMap(({ start, end, inPoint, speed, pauses }) => {
    const last = inPoint + (end - start) * speed;
    const found: Stretch[] = [];
    let cursor = inPoint;
    for (const pause of [...pauses, { startSeconds: last, endSeconds: last }]) {
      const until = Math.min(pause.startSeconds, last);
      if (until - cursor >= SHORTEST_SPEECH) found.push({ start: start + (cursor - inPoint) / speed, end: start + (until - inPoint) / speed });
      cursor = Math.max(cursor, pause.endSeconds);
    }
    return found;
  });
  const windows: Stretch[] = [];
  for (const span of spoken.sort((a, b) => a.start - b.start)) {
    const before = windows[windows.length - 1];
    if (before && span.start - before.end < BRIDGE) before.end = Math.max(before.end, span.end);
    else windows.push({ ...span });
  }
  return windows;
}

const ease = (share: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, share)));

/** 1 while somebody speaks and 0 when nobody does. It is down already when the first word comes. */
export function duckShare(windows: readonly Stretch[], seconds: number): number {
  let share = 0;
  for (const { start, end } of windows) {
    if (start - DOWN_SECONDS > seconds) break;
    if (end + UP_SECONDS < seconds) continue;
    share = Math.max(share, seconds < start ? ease((seconds - start + DOWN_SECONDS) / DOWN_SECONDS) : seconds <= end ? 1 : 1 - ease((seconds - end) / UP_SECONDS));
  }
  return share;
}

export interface VolumeShape {
  points?: readonly VolumePoint[];
  duckDb?: number;
  windows: readonly Stretch[];
  /** Of the clip, on the timeline. */
  start: number;
}

/** True when the volume of a clip changes over time in one of these ways. */
export const hasShape = ({ points, duckDb, windows }: VolumeShape): boolean => Boolean(points?.length) || (duckDb !== undefined && windows.length > 0);

export function shapeGain({ points, duckDb, windows, start }: VolumeShape, seconds: number): number {
  const ducked = duckDb === undefined ? 0 : duckDb * duckShare(windows, seconds);
  return 10 ** ((pointsDb(points, seconds - start) + ducked) / 20);
}

/** Samples from one worked out value to the next. */
const STEP = 48;

/** The gain of `count` samples in a row, from sample `from` of the clip on. Any two calls join without a seam. */
export function shapeSamples(shape: VolumeShape, from: number, count: number, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(count);
  const at = (step: number) => shapeGain(shape, shape.start + (step * STEP) / rate);
  let step = Math.floor(from / STEP);
  let a = at(step);
  let b = at(step + 1);
  for (let i = 0; i < count; i++) {
    const place = (from + i) / STEP;
    if (place >= step + 1) {
      step += 1;
      a = b;
      b = at(step + 1);
    }
    out[i] = a + (b - a) * (place - step);
  }
  return out;
}

interface HeardClip {
  assetId: string;
  effects: { audio?: { cleanAssetId?: string; duckUnderVoiceDb?: number } } | null;
}

/** The files whose pauses are needed for a project. None while no clip gets quieter under speech. */
export function filesToListenTo(tracks: readonly { role?: string; muted?: boolean; clips: readonly HeardClip[] }[]): string[] {
  const ducks = ({ effects }: HeardClip) => effects?.audio?.duckUnderVoiceDb !== undefined;
  if (!tracks.some((track) => track.clips.some(ducks))) return [];
  const heard = tracks.filter((track) => !track.muted && track.role !== 'SFX').flatMap((track) => track.clips.filter((clip) => !ducks(clip)));
  return [...new Set(heard.map((clip) => clip.effects?.audio?.cleanAssetId ?? clip.assetId))];
}
