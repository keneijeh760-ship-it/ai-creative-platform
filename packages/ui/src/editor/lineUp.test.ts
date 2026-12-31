import type { ClipView, CompositionView, TrackView } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import type { LocalMediaAsset } from '../platform';
import { entryGain, planPlayback } from './composition';
import { coveredSound, placeFor, videosFor } from './lineUp';
import { addPoint, movePoint } from './VolumePoints';

const time = (seconds: number) => ({ numerator: Math.round(seconds * 48_000), denominator: 48_000 });
const clip = (id: string, assetId: string, start: number, duration: number, inPoint = 0, extra: Partial<ClipView> = {}): ClipView => ({
  ...{ id, trackId: 't', assetId, linkedClipId: null, sortIndex: 0, outPoint: null, label: null, effects: null },
  ...{ start: time(start), duration: time(duration), inPoint: time(inPoint) },
  ...extra,
});
const track = (kind: 'VIDEO' | 'AUDIO', clips: ClipView[]): TrackView =>
  ({ id: `${kind}-${clips[0]?.id}`, kind, role: kind === 'VIDEO' ? 'PRIMARY_VIDEO' : 'MUSIC', name: kind, sortIndex: 0, locked: false, muted: false, clips }) as TrackView;
const composition = (...tracks: TrackView[]) => ({ id: 'c', width: 1920, height: 1080, frameRate: { numerator: 30, denominator: 1 }, tracks, titles: [] }) as unknown as CompositionView;
const asset = (id: string, kind: 'VIDEO' | 'AUDIO') => ({ id, kind, bindingStatus: 'available', fileName: id, durationSeconds: 100, previewUrl: '' }) as LocalMediaAsset;
const assets = [asset('cam', 'VIDEO'), asset('cam2', 'VIDEO'), asset('mic', 'AUDIO')];

describe('where a recording belongs', () => {
  it('counts trims on both sides and starts on a frame without losing the exact place', () => {
    const mic = clip('m', 'mic', 0, 20, 1);
    const video = clip('v', 'cam', 5, 30, 2);
    const place = placeFor(composition(track('VIDEO', [video]), track('AUDIO', [mic])), mic, video, 4.01);
    // Second 1 of the recording is second 5.01 of the video, which is on the timeline at 8.01.
    expect(place).toMatchObject({ start: 241 / 30 });
    if (typeof place === 'string') throw new Error(place);
    expect(place.start - place.inPoint).toBeCloseTo(8.01 - 1, 6);
    expect(place.duration * 30).toBeCloseTo(599, 6);
  });

  it('cuts off what was recorded before the timeline starts, and refuses a taken or a missing place', () => {
    const mic = clip('m', 'mic', 40, 20);
    const video = clip('v', 'cam', 0, 10);
    const alone = composition(track('VIDEO', [video]), track('AUDIO', [mic]));
    expect(placeFor(alone, mic, video, -3)).toEqual({ start: 0, inPoint: 3, duration: 17 });
    expect(placeFor(alone, mic, video, 12)).toBe('outside');
    expect(placeFor(composition(track('VIDEO', [video]), track('AUDIO', [mic, clip('n', 'mic', 2, 3)])), mic, video, 0)).toBe('busy');
  });

  it('tries the nearest video first, each file once, and only turns down what the recording covers', () => {
    const videos = [clip('far', 'cam2', 0, 5), clip('one', 'cam', 5, 5), clip('two', 'cam', 10, 5), clip('slow', 'cam2', 15, 5, 0, { effects: { speed: 0.5 } })];
    const mic = clip('m', 'mic', 5, 5.05);
    const all = composition(track('VIDEO', videos), track('AUDIO', [mic]));
    expect(videosFor(all, assets, mic).map((item) => item.id)).toEqual(['one', 'far']);
    expect(coveredSound(all, assets, 'cam', { start: 5, inPoint: 0, duration: 5.05 })).toEqual(['one']);
  });
});

describe('volume points', () => {
  it('adds a point without changing the sound, and moves one no further than its neighbours', () => {
    const points = [{ at: 0, db: 0 }, { at: 4, db: -20 }];
    const more = addPoint(points, 2);
    expect(more[1]).toEqual({ at: 2, db: -10 });
    expect(addPoint(more, 2.01)).toEqual(more);
    expect(movePoint(more, 1, { at: 9, db: 40 }, 10)[1]).toEqual({ at: 3.95, db: 12 });
    expect(movePoint(more, 2, { at: 99, db: -21.2 }, 10)[2]).toEqual({ at: 10, db: -21 });
  });

  it('plays them in the preview, and music lower while somebody speaks', () => {
    const music = clip('b', 'mic', 0, 20, 0, { effects: { audio: { duckUnderVoiceDb: -20, points: [{ at: 1, db: 0 }, { at: 2, db: -6 }] } } });
    const all = composition(track('VIDEO', [clip('v', 'cam', 0, 20)]), track('AUDIO', [music]));
    const plan = planPlayback(all, assets, new Map([['cam', [{ startSeconds: 0, endSeconds: 10 }, { startSeconds: 15, endSeconds: 100 }]]]));
    const entry = plan.entries.find((item) => item.clip.id === 'b')!;
    const db = (at: number) => 20 * Math.log10(entryGain(entry, entry.clip.effects ?? {}, plan, at));
    for (const [at, wanted] of [[0.5, 0], [1.5, -3], [5, -6], [12, -26], [17, -6]] as const) expect(db(at), `${at}`).toBeCloseTo(wanted, 3);
  });
});
