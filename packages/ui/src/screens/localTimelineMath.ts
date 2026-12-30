import type { CompositionView, RationalTime } from '@acp/contracts';
import { rationalSeconds, rationalToSeconds } from '@acp/contracts';

export const DEFAULT_PX_PER_SEC = 48;
export const MIN_PX_PER_SEC = 1;
export const MAX_PX_PER_SEC = 600;
export const SNAP_PX = 8;
export const SNAP_RELEASE_PX = 12;

export interface SnapTarget {
  time: number;
  kind: 'origin' | 'playhead' | 'clip-start' | 'clip-end' | 'boundary' | 'beat' | 'marker';
}

export interface SnapResult {
  seconds: number;
  rational: RationalTime;
  target: SnapTarget | null;
}

export function clampZoom(pxPerSec: number): number {
  return Math.min(MAX_PX_PER_SEC, Math.max(MIN_PX_PER_SEC, pxPerSec));
}

export function zoomBy(pxPerSec: number, direction: 1 | -1): number {
  return clampZoom(direction > 0 ? pxPerSec * 1.25 : pxPerSec / 1.25);
}

export function fitPxPerSec(durationSeconds: number, viewportWidth: number): number {
  const usable = Math.max(120, viewportWidth - 64);
  return clampZoom(usable / Math.max(durationSeconds, 1));
}

export function collectSnapTargets(
  composition: CompositionView | null,
  playheadSeconds: number,
  ignoreClipIds: Iterable<string> = [],
): SnapTarget[] {
  const ignored = new Set(ignoreClipIds);
  const targets: SnapTarget[] = [
    { time: 0, kind: 'origin' },
    { time: Math.max(0, playheadSeconds), kind: 'playhead' },
  ];
  if (!composition) return targets;
  let boundary = 0;
  for (const track of composition.tracks) {
    for (const clip of track.clips) {
      const start = rationalToSeconds(clip.start);
      const end = start + rationalToSeconds(clip.duration);
      boundary = Math.max(boundary, end);
      if (ignored.has(clip.id)) continue;
      targets.push({ time: start, kind: 'clip-start' }, { time: end, kind: 'clip-end' });
    }
  }
  if (boundary > 0) targets.push({ time: boundary, kind: 'boundary' });
  return targets;
}

export function snapTimelineSeconds(input: {
  seconds: number;
  pxPerSec: number;
  targets: SnapTarget[];
  enabled: boolean;
  previous?: SnapTarget | null;
}): SnapResult {
  const raw = Math.max(0, input.seconds);
  if (!input.enabled) return { seconds: raw, rational: rationalSeconds(raw), target: null };
  const threshold = SNAP_PX / Math.max(input.pxPerSec, 1);
  const release = SNAP_RELEASE_PX / Math.max(input.pxPerSec, 1);
  if (input.previous && Math.abs(raw - input.previous.time) <= release) {
    return { seconds: input.previous.time, rational: rationalSeconds(input.previous.time), target: input.previous };
  }
  let best: SnapTarget | null = null;
  let bestDelta = threshold;
  for (const target of input.targets) {
    const delta = Math.abs(raw - target.time);
    if (delta <= bestDelta) {
      best = target;
      bestDelta = delta;
    }
  }
  const seconds = best ? best.time : raw;
  return { seconds, rational: rationalSeconds(seconds), target: best };
}

export function scrollToKeepVisible(scrollLeft: number, viewportWidth: number, playheadSeconds: number, pxPerSec: number): number {
  const x = playheadSeconds * pxPerSec;
  if (x < scrollLeft + 24) return Math.max(0, x - 24);
  if (x > scrollLeft + viewportWidth - 24) return Math.max(0, x - viewportWidth + 24);
  return scrollLeft;
}

export function zoomAroundPlayhead(input: {
  pxPerSec: number;
  nextPxPerSec: number;
  playheadSeconds: number;
  scrollLeft: number;
  viewportWidth: number;
}): { pxPerSec: number; scrollLeft: number } {
  const pxPerSec = clampZoom(input.nextPxPerSec);
  const playheadX = input.playheadSeconds * input.pxPerSec;
  const offset = playheadX - input.scrollLeft;
  const nextScroll = Math.max(0, input.playheadSeconds * pxPerSec - offset);
  return { pxPerSec, scrollLeft: Math.min(nextScroll, Math.max(0, input.playheadSeconds * pxPerSec - input.viewportWidth / 2)) };
}
