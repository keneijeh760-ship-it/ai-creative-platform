import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drawFace } from './drawn-face.fixture';
import { type Face, FACE_PICTURE, faceFinder, faceInset } from './faces';
import { followFace, pickFace, type Region, restOnFace, searchFaces } from './reframe';

const file = readFileSync(new URL('../models/blaze_face_short_range.tflite', import.meta.url));
const finder = faceFinder(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const face = (x: number, y = 0.4, size = 0.15): Face => ({ x, y, width: size, height: size, sure: 0.9 });
const WIDE = { width: 1920, height: 1080 };
const TALL = { width: 1080, height: 1920 };

/** Where a point of the source is in the frame, by the rules the preview and the export use. */
function inFrame(share: number, side: 'x' | 'y', framing: { scale: number; x: number; y: number }, source: typeof WIDE, frame: typeof WIDE): number {
  const fit = Math.min(frame.width / source.width, frame.height / source.height);
  const size = side === 'x' ? (source.width * fit) / frame.width : (source.height * fit) / frame.height;
  return ((1 - size) / 2 + share * size - framing[side] * (1 - 1 / framing.scale)) * framing.scale;
}

describe('finding faces', () => {
  it.each([[64, 60, 26], [40, 60, 20], [90, 70, 14], [64, 60, 40]])('finds a drawn face at %i, %i', (x, y, radius) => {
    const faces = finder.find(drawFace(FACE_PICTURE, FACE_PICTURE, { x, y, radius }), { width: FACE_PICTURE, height: FACE_PICTURE });
    expect(faces).toHaveLength(1);
    expect(Math.abs(faces[0]!.x * FACE_PICTURE - x)).toBeLessThan(3);
    expect(Math.abs(faces[0]!.y * FACE_PICTURE - y)).toBeLessThan(12);
  }, 30_000);

  it('finds nothing in an empty picture, and refuses a file that is not a model', () => {
    expect(finder.find(new Uint8Array(FACE_PICTURE * FACE_PICTURE * 4).fill(120), { width: 128, height: 128 })).toEqual([]);
    expect(() => faceFinder(new ArrayBuffer(64))).toThrow(/not a TensorFlow Lite file/);
    expect(faceInset(1920, 1080)).toEqual({ x: 0, y: 0.21875, width: 1, height: 0.5625 });
  }, 30_000);

  it('looks near the last place first, and closer only when asked', async () => {
    const seen: Region[] = [];
    // A model that sees a small face at 1500, 300 only in small parts.
    const look = async (region: Region) => {
      seen.push(region);
      const x = (1500 - region.x) / region.size;
      const y = (300 - region.y) / region.size;
      return region.size < 700 && x > 0.1 && x < 0.9 && y > 0.1 && y < 0.9 ? [{ x, y, width: 80 / region.size, height: 80 / region.size, sure: 0.9 }] : [];
    };
    expect(await searchFaces(look, WIDE, null, false)).toEqual([]);
    const shallow = seen.length;
    const found = await searchFaces(look, WIDE, null, true);
    expect(found).toHaveLength(1);
    expect(found[0]!.x).toBeCloseTo(1500 / 1920);
    expect(found[0]!.y).toBeCloseTo(300 / 1080);
    expect(seen.length).toBeGreaterThan(shallow * 2);
    seen.length = 0;
    expect(await searchFaces(look, WIDE, found[0]!, true)).toHaveLength(1);
    expect(seen).toHaveLength(1);
  });

  it('stays with the person it follows', () => {
    const [small, large] = [face(0.2, 0.4, 0.1), face(0.8, 0.4, 0.3)];
    expect(pickFace([small, large], null)).toBe(large);
    expect(pickFace([small, large], face(0.25))).toBe(small);
    expect(pickFace([], null)).toBeNull();
  });
});

describe('keeping a face in the frame', () => {
  it('rests in one place while somebody only moves a little, with the face in the middle and no black at the edges', () => {
    const moments = [0.68, 0.7, 0.72, 0.7, 0.69].map((x, i) => ({ at: i / 2, face: face(x) }));
    const path = followFace(moments, WIDE, TALL);
    expect(path).toHaveLength(1);
    const { framing } = path[0]!;
    expect(framing.scale).toBe(3.17);
    expect(inFrame(0.7, 'x', framing, WIDE, TALL)).toBeCloseTo(0.5, 1);
    expect(inFrame(0, 'y', framing, WIDE, TALL)).toBeLessThanOrEqual(0.001);
    expect(inFrame(1, 'y', framing, WIDE, TALL)).toBeGreaterThanOrEqual(0.999);
  });

  it.each([[0.02], [0.98]])('never shows black beside the picture, with the face at %d', (x) => {
    const framing = restOnFace([{ at: 0, face: face(x) }], WIDE, TALL);
    expect(inFrame(0, 'x', framing, WIDE, TALL)).toBeLessThanOrEqual(0.001);
    expect(inFrame(1, 'x', framing, WIDE, TALL)).toBeGreaterThanOrEqual(0.999);
  });

  it('follows somebody who walks, and keeps the face in sight at every look', () => {
    const moments = Array.from({ length: 21 }, (_, i) => ({ at: i / 2, face: face(i < 5 ? 0.2 : i > 15 ? 0.8 : 0.2 + (0.6 * (i - 5)) / 10) }));
    const path = followFace(moments, WIDE, TALL);
    expect(path.length).toBeGreaterThan(2);
    expect(path.length).toBeLessThanOrEqual(40);
    expect(path.every((key, i) => i === 0 || key.at > path[i - 1]!.at)).toBe(true);
    for (const { at, face: here } of moments) {
      const after = path.find((key) => key.at >= at) ?? path.at(-1)!;
      const before = [...path].reverse().find((key) => key.at <= at) ?? path[0]!;
      const share = after === before ? 0 : (at - before.at) / (after.at - before.at);
      const x = before.framing.x + (after.framing.x - before.framing.x) * share;
      const seen = inFrame(here.x, 'x', { ...before.framing, x }, WIDE, TALL);
      expect(seen).toBeGreaterThan(0.25);
      expect(seen).toBeLessThan(0.75);
    }
  });

  it('is not thrown off by one wrong look, and keeps a closer zoom that was chosen', () => {
    const moments = [0.3, 0.3, 0.9, 0.3, 0.3].map((x, i) => ({ at: i / 2, face: face(x) }));
    expect(followFace(moments, WIDE, TALL)).toHaveLength(1);
    expect(followFace(moments, WIDE, WIDE, 2)[0]!.framing.scale).toBe(2);
    expect(inFrame(0.4, 'y', followFace(moments, WIDE, WIDE, 2)[0]!.framing, WIDE, WIDE)).toBeCloseTo(0.42, 1);
  });

  it('never makes more keyframes than a clip can hold', () => {
    const moments = Array.from({ length: 90 }, (_, i) => ({ at: i / 2, face: face(0.5 + 0.35 * Math.sin(i / 2)) }));
    expect(followFace(moments, WIDE, TALL).length).toBeLessThanOrEqual(40);
  });
});
