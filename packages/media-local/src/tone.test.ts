import { describe, expect, it } from 'vitest';
import { curveAt, PLAIN_CURVE, toneAt, toneFile, toneTables } from './tone';

describe('tone tables', () => {
  it('has nothing to do for plain settings', () => {
    for (const plain of [null, {}, { exposure: 0, shadows: 0 }, { curves: { all: [...PLAIN_CURVE] } }]) expect(toneTables(plain)).toBeNull();
  });

  it('never turns lighter into darker at any setting of light', () => {
    for (const exposure of [-1, 0, 1])
      for (const highlights of [-1, 0, 1])
        for (const shadows of [-1, 0, 1]) {
          const table = toneTables({ exposure, highlights, shadows, curves: { all: [0, 0.2, 0.5, 0.8, 1] } })![0];
          table.forEach((value, i) => i && expect(value).toBeGreaterThanOrEqual(table[i - 1]! - 1e-6));
          expect(table[0]).toBe(0);
        }
  });

  it('changes the part it is named after most', () => {
    const lift = (settings: object, at: number) => toneAt(toneTables(settings)![0], at) - at;
    expect(lift({ shadows: 1 }, 0.25)).toBeGreaterThan(2 * lift({ shadows: 1 }, 0.8));
    expect(lift({ highlights: -1 }, 0.75)).toBeLessThan(2 * lift({ highlights: -1 }, 0.2));
  });

  it('passes through the points of a curve, and one color leaves the others alone', () => {
    const curve = [0.1, 0.2, 0.7, 0.7, 0.9];
    curve.forEach((y, i) => expect(curveAt(curve, i / 4)).toBeCloseTo(y, 6));
    const [red, green] = toneTables({ curves: { red: curve } })!;
    expect(red[16]).toBeCloseTo(0.7, 5);
    expect(green[16]).toBeCloseTo(0.5, 6);
    expect(toneFile([red, green, green]).trim().split('\n')).toHaveLength(34);
  });
});
