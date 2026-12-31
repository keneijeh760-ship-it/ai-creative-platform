import { describe, expect, it } from 'vitest';
import { CURVE_SPEED, FLAT_CURVE, MOST_CURVE_POINTS, SPEED_CURVES } from '../../../media-local/src/speed-curve';
import { addPoint, heightOf, movePoint, removePoint, speedOf } from './speedPoints';

describe('points of a speed curve', () => {
  it('reads the speed back from the height, and makes normal speed easy to hit', () => {
    for (const speed of [CURVE_SPEED.min, 0.5, 2.5, CURVE_SPEED.max]) expect(speedOf(heightOf(speed))).toBeCloseTo(speed, 2);
    expect(speedOf(heightOf(1.05))).toBe(1);
  });

  it('keeps points in order and in range, and the ends in place', () => {
    const { points } = SPEED_CURVES[0]!;
    expect(movePoint(points, 0, { at: 0.5, speed: 100 })[0]).toEqual({ at: 0, speed: CURVE_SPEED.max });
    const moved = movePoint(points, 2, { at: 0.99 });
    expect(moved.every((point, i) => i === 0 || point.at > moved[i - 1]!.at)).toBe(true);
  });

  it('adds a point in the widest gap up to the limit, and never removes an end', () => {
    let points = FLAT_CURVE;
    for (let more = addPoint(points); more; more = addPoint(points)) points = more.points;
    expect(points.length).toBe(MOST_CURVE_POINTS);
    expect(points.every((point, i) => point.speed === 1 && (i === 0 || point.at > points[i - 1]!.at))).toBe(true);
    expect(removePoint(points, 0)).toEqual(points);
    expect(removePoint(points, 3)).toHaveLength(MOST_CURVE_POINTS - 1);
  });
});
