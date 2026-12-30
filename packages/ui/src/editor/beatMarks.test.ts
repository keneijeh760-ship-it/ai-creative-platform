import type { ClipView } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { beatTimes } from './beatMarks';

const s = (seconds: number) => ({ numerator: Math.round(seconds * 1000), denominator: 1000 });
const clip = (speed?: number): ClipView => ({
  id: 'c', trackId: 't', assetId: 'a', linkedClipId: null, sortIndex: 0, label: null, outPoint: null,
  start: s(10), duration: s(2), inPoint: s(1),
  effects: speed === undefined ? null : { speed },
});

describe('beats on the timeline', () => {
  it('follow the trim, the place and the speed of the clip', () => {
    const beats = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5];
    expect(beatTimes(clip(), beats)).toEqual([10, 10.5, 11, 11.5, 12]);
    expect(beatTimes(clip(2), beats)).toEqual([10, 10.25, 10.5, 10.75, 11, 11.25, 11.5, 12]);
    expect(beatTimes(clip(0), beats)).toEqual([]);
  });
});
