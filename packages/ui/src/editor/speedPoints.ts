import { CURVE_SPEED, curveSpeed, MOST_CURVE_POINTS, POINT_GAP, type SpeedPoint } from '../../../media-local/src/speed-curve';

const DOUBLINGS = Math.log2(CURVE_SPEED.max / CURVE_SPEED.min);

/** Height of a speed in the graph, from 0 at the bottom to 1. Twice as fast is always the same distance. */
export const heightOf = (speed: number): number => Math.log2(speed / CURVE_SPEED.min) / DOUBLINGS;

export function speedOf(height: number): number {
  const speed = CURVE_SPEED.min * 2 ** (Math.min(1, Math.max(0, height)) * DOUBLINGS);
  // Normal speed is easy to hit.
  return Math.abs(Math.log2(speed)) < 0.09 ? 1 : Math.round(speed * 100) / 100;
}

/** The first and the last point only move up and down. The others stay between their neighbours. */
export function movePoint(points: readonly SpeedPoint[], index: number, to: Partial<SpeedPoint>): SpeedPoint[] {
  return points.map((point, i) => {
    if (i !== index) return point;
    const [before, after] = [points[i - 1], points[i + 1]];
    const at = before && after ? Math.min(after.at - POINT_GAP, Math.max(before.at + POINT_GAP, to.at ?? point.at)) : point.at;
    return { at: Math.round(at * 1000) / 1000, speed: Math.min(CURVE_SPEED.max, Math.max(CURVE_SPEED.min, to.speed ?? point.speed)) };
  });
}

/** Puts a point in the middle of the widest gap, on the curve as it is. Null when there is no room. */
export function addPoint(points: readonly SpeedPoint[]): { points: SpeedPoint[]; index: number } | null {
  if (points.length >= MOST_CURVE_POINTS) return null;
  let index = 1;
  for (let i = 2; i < points.length; i++) if (points[i]!.at - points[i - 1]!.at > points[index]!.at - points[index - 1]!.at + 1e-9) index = i;
  const [a, b] = [points[index - 1]!, points[index]!];
  if (b.at - a.at < POINT_GAP * 2) return null;
  const at = Math.round(((a.at + b.at) / 2) * 1000) / 1000;
  return { points: [...points.slice(0, index), { at, speed: Math.round(curveSpeed(points, at) * 100) / 100 }, ...points.slice(index)], index };
}

export const removePoint = (points: readonly SpeedPoint[], index: number): SpeedPoint[] => (index > 0 && index < points.length - 1 ? points.filter((_, i) => i !== index) : [...points]);

/** The curve as an SVG path in a box of this size. */
export function curvePath(points: readonly SpeedPoint[], width: number, height: number): string {
  return Array.from({ length: 61 }, (_, i) => `${i ? 'L' : 'M'}${((i / 60) * width).toFixed(1)} ${((1 - heightOf(curveSpeed(points, i / 60))) * height).toFixed(1)}`).join('');
}
