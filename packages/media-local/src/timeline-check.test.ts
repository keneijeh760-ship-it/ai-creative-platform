import { describe, expect, it } from 'vitest';
import { type CheckedTimeline, findTimelineProblems } from './timeline-check';

const t = (seconds: number) => ({ numerator: Math.round(seconds * 30), denominator: 30 });
const clip = (start: number, duration: number, more: object = {}) => ({ assetId: 'a', start: t(start), duration: t(duration), inPoint: t(0), ...more });
const upright = [{ id: 'a', width: 1080, height: 1920 }];
const film = (clips: ReturnType<typeof clip>[], more: Partial<CheckedTimeline> = {}): CheckedTimeline => ({ width: 1080, height: 1920, tracks: [{ kind: 'VIDEO', role: 'PRIMARY_VIDEO', clips }], ...more });
const ids = (...args: Parameters<typeof findTimelineProblems>) => findTimelineProblems(...args).map((problem) => problem.id);

describe('timeline check', () => {
  it('has nothing to say about a whole video', () => expect(ids(film([clip(0, 5), clip(5, 5)]), upright, new Map([['a', 5]]))).toEqual([]));
  it('sees an upright video in a wide frame, unless it covers the frame', () => {
    const wide = { width: 1920, height: 1080 };
    expect(ids(film([clip(0, 5)], wide), upright)).toEqual(['bars']);
    expect(ids(film([clip(0, 5, { effects: { transform: { scale: 3.17 } } })], wide), upright)).toEqual([]);
    expect(ids(film([clip(0, 5)], { width: 1080, height: 1920 }), [{ id: 'a', width: 1080, height: 1440 }])).toEqual([]);
  });
  it('sees holes, and sound that goes on without a picture', () => {
    expect(ids(film([clip(1, 2), clip(4, 2)]), upright)).toEqual(['gap', 'gap']);
    const sound = { kind: 'AUDIO', role: 'MUSIC', clips: [clip(0, 9)] };
    const picture = { kind: 'VIDEO', role: 'PRIMARY_VIDEO', clips: [clip(0, 5)] };
    expect(ids(film([], { tracks: [picture, sound] }), upright)).toEqual(['no-picture']);
    expect(ids(film([], { tracks: [picture, { ...sound, muted: true }] }), upright)).toEqual([]);
  });
  it('sees a dark end card that is still in the last clip, also at another speed', () => {
    expect(findTimelineProblems(film([clip(0, 10)]), upright, new Map([['a', 7]]))).toEqual([{ id: 'dark-end', text: expect.stringContaining('The last 3 s') }]);
    expect(findTimelineProblems(film([clip(0, 5, { effects: { speed: 2 } })]), upright, new Map([['a', 7]]))[0]!.text).toContain('The last 1.5 s');
    expect(ids(film([clip(0, 7)]), upright, new Map([['a', 7]]))).toEqual([]);
  });
  it('sees text that nobody can read', () => expect(ids(film([clip(0, 5)], { titles: [{ text: 'Hi', startSeconds: 1, durationSeconds: 0.3 }] }), upright)).toEqual(['short-text']));
});
