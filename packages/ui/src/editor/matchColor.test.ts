import { describe, expect, it } from 'vitest';
import { corrected, factsOf, graded, matched, withColors } from './matchColor';

/** A picture with light and dark parts in several colors. */
const scene = Array.from({ length: 400 }, (_, i) => {
  const light = 0.05 + (0.9 * (i % 40)) / 39;
  const hue = Math.floor(i / 40);
  return [0, 1, 2].map((channel) => Math.min(1, Math.max(0, light + 0.12 * Math.sin(hue + channel * 2.1))));
}).flat();
const shot = (red: number, green: number, blue: number, scale: number) => scene.map((value, i) => value * scale * [red, green, blue][i % 3]!);

describe('color correction', () => {
  it('makes a dark, yellow picture lighter and less yellow', () => {
    const pixels = shot(1, 0.95, 0.6, 0.45);
    const [before, after] = [factsOf(pixels), factsOf(graded(pixels, corrected(pixels)))];
    expect(after.light[2]).toBeGreaterThan(before.light[2]! + 0.05);
    expect(after.light[4]).toBeGreaterThan(before.light[4]! + 0.1);
    expect(after.warm / after.light[2]!).toBeLessThan(before.warm / before.light[2]!);
  });

  it('leaves a good picture nearly as it is, and an empty one alone', () => {
    const pixels = graded(scene, {});
    const made = graded(pixels, corrected(pixels));
    const change = made.reduce((sum, value, i) => sum + Math.abs(value - pixels[i]!), 0) / made.length;
    expect(change).toBeLessThan(0.04);
    expect(corrected(Array.from({ length: 300 }, () => 0.5))).toEqual({});
  });

  it('does not take the warmth out of a warm scene that is lit well', () => {
    const stops = [[16, 20, 24], [154, 122, 92], [232, 238, 244]];
    const pixels = Array.from({ length: 144 }, (_, i) => {
      const at = (i / 143) * 2;
      const [from, to] = at < 1 ? [stops[0]!, stops[1]!] : [stops[1]!, stops[2]!];
      return from.map((value, channel) => (value + (to[channel]! - value) * (at % 1)) / 255);
    }).flat();
    const { color, look } = corrected(pixels);
    expect(Math.abs(look?.temperature ?? 0)).toBeLessThan(0.25);
    expect(Math.abs((color?.saturation ?? 1) - 1)).toBeLessThan(0.2);
  });

  it('brings two shots of one scene close together', () => {
    const [cold, warm] = [shot(0.7, 0.8, 1, 0.6), shot(1, 0.93, 0.8, 0.95)];
    const [far, near] = [cold, graded(cold, matched(cold, warm))].map((pixels) => pixels.reduce((sum, value, i) => sum + Math.abs(value - warm[i]!), 0) / pixels.length);
    expect(near!).toBeLessThan(far! * 0.25);
  });

  it('keeps the filter for a correction and drops it for a match', () => {
    const now = { speed: 2, look: { id: 'sepia', strength: 0.5, exposure: 1, curves: { all: [0, 0.3, 0.5, 0.75, 1] } } };
    expect(withColors(now, { look: { tint: 0.1 } }, true)).toEqual({ speed: 2, look: { id: 'sepia', strength: 0.5, tint: 0.1, curves: now.look.curves } });
    expect(withColors(now, {}, false)).toEqual({ speed: 2 });
  });
});
