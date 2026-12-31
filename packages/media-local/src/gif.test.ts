import { describe, expect, it } from 'vitest';
import { gifFrameAt, gifTiming } from './gif';

/** Only the parts that carry timing. The picture data is one empty block. */
const gif = (delays: number[], loops?: number) =>
  new Uint8Array([
    ...[...'GIF89a'].map((c) => c.charCodeAt(0)), 1, 0, 1, 0, 0x80, 0, 0, ...Array<number>(6).fill(0),
    ...(loops === undefined ? [] : [0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, loops, 0, 0]),
    ...delays.flatMap((delay) => [0x21, 0xf9, 4, 0, delay & 255, delay >> 8, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0x44, 0]),
    0x3b,
  ]);
const shown = (bytes: Uint8Array, frames: number[], fps = 30) => frames.map((frame) => gifFrameAt(gifTiming(bytes), frame, fps));

describe('GIF timing', () => {
  it('keeps uneven delays and starts again at the end', () => {
    expect(gifTiming(gif([10, 50, 300], 0))).toEqual({ delays: [10, 50, 300], plays: Infinity });
    expect(shown(gif([10, 50, 300]), [0, 2, 3, 17, 18, 107, 108, 111])).toEqual([0, 0, 1, 1, 2, 2, 0, 1]);
  });
  it('shows a missing delay for a tenth of a second', () => {
    expect(gifTiming(gif([0, 1, 2])).delays).toEqual([10, 10, 2]);
  });
  it('stops on the last frame after the number of plays in the file', () => {
    expect(shown(gif([10, 10], 2), [5, 6, 11, 12, 900])).toEqual([1, 0, 1, 1, 1]);
  });
  it('reads one frame, and a file that breaks off', () => {
    expect(shown(gif([10]), [0, 500])).toEqual([0, 0]);
    expect(gifTiming(gif([10, 20]).subarray(0, 45)).delays.length).toBeLessThanOrEqual(2);
    expect(gifFrameAt(gifTiming(new Uint8Array(4)), 9, 30)).toBe(0);
  });
});
