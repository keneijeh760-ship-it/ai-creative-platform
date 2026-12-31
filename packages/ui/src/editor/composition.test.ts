import type { ClipEffects, ClipView, CompositionView, TrackView } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import type { LocalMediaAsset, LocalMediaKind } from '../platform';
import {
  colorMatrix,
  entryGain,
  nearestFreeShift,
  nearestFreeStart,
  neighbourLimits,
  normaliseEffects,
  onePerGroup,
  parseTimecode,
  planPlayback,
  rulerSteps,
  sourceLimit,
  timecode,
  toTime,
  transformStyle,
  visibleEntry,
} from './composition';

const time = (seconds: number) => ({ numerator: Math.round(seconds * 1000), denominator: 1000 });

function clip(id: string, start: number, duration: number, extra: Partial<ClipView> = {}): ClipView {
  return {
    id,
    trackId: 't',
    assetId: 'video',
    linkedClipId: null,
    sortIndex: 0,
    start: time(start),
    duration: time(duration),
    inPoint: time(0),
    outPoint: null,
    label: null,
    effects: null,
    ...extra,
  };
}
function track(
  id: string,
  kind: 'VIDEO' | 'AUDIO',
  sortIndex: number,
  clips: ClipView[],
  extra: Partial<TrackView> = {},
): TrackView {
  return {
    id,
    kind,
    role: kind === 'VIDEO' ? 'PRIMARY_VIDEO' : 'PRIMARY_AUDIO',
    name: id,
    sortIndex,
    muted: false,
    locked: false,
    clips: clips.map((item) => ({ ...item, trackId: id })),
    ...extra,
  };
}
const composition = (...tracks: TrackView[]): CompositionView => ({
  id: 'c',
  name: 'Main',
  frameRate: { numerator: 30, denominator: 1 },
  width: 1920,
  height: 1080,
  tracks,
});
const asset = (
  id: string,
  kind: LocalMediaKind,
  bindingStatus: LocalMediaAsset['bindingStatus'] = 'available',
) =>
  ({
    id,
    kind,
    bindingStatus,
    fileName: id,
    durationSeconds: 10,
    previewUrl: `acplocal://${id}`,
  }) as LocalMediaAsset;
const assets = [
  asset('video', 'VIDEO'),
  asset('broll', 'VIDEO'),
  asset('music', 'AUDIO'),
  asset('gone', 'VIDEO', 'missing'),
];

describe('planPlayback', () => {
  it('shows the highest unmuted video track', () => {
    const v1 = track('V1', 'VIDEO', 0, [clip('a', 0, 10)]);
    const v2 = track('V2', 'VIDEO', 2, [clip('b', 2, 3, { assetId: 'broll' })]);
    const plan = planPlayback(composition(v1, v2), assets);
    expect(visibleEntry(plan, 1)?.clip.id).toBe('a');
    expect(visibleEntry(plan, 3)?.clip.id).toBe('b');
    expect(visibleEntry(plan, 5)?.clip.id).toBe('a');
    expect(visibleEntry(planPlayback(composition(v1, { ...v2, muted: true }), assets), 3)?.clip.id).toBe('a');
  });

  it('shows nothing in a gap and reports offline media in place', () => {
    const plan = planPlayback(
      composition(track('V1', 'VIDEO', 0, [clip('a', 0, 2), clip('b', 4, 2, { assetId: 'gone' })])),
      assets,
    );
    expect(visibleEntry(plan, 3)).toBeNull();
    expect(visibleEntry(plan, 5)?.media).toBe('offline');
    expect(plan.duration).toBe(6);
  });

  const soundOf = (picture: ClipView, sound: ClipView, muted = false) => {
    const plan = planPlayback(
      composition(track('V1', 'VIDEO', 0, [picture]), track('A1', 'AUDIO', 1, [sound], { muted })),
      assets,
    );
    return Object.fromEntries(plan.entries.map((entry) => [entry.clip.id, entry.hasSound]));
  };

  it('plays detached sound once: from the audio track, even when that file is a video', () => {
    expect(soundOf(clip('v', 0, 5), clip('s', 0, 5))).toEqual({ v: false, s: true });
    // Same file, but out of sync and unlinked: two separate sounds.
    expect(soundOf(clip('v', 0, 5), clip('s', 1, 4))).toEqual({ v: true, s: true });
    expect(soundOf(clip('v', 0, 5), clip('s', 0, 5, { assetId: 'music' }))).toEqual({ v: true, s: true });
  });

  it('silences a linked picture clip at any offset, and while the audio track is muted', () => {
    expect(soundOf(clip('v', 0, 5), clip('s', 7, 2, { linkedClipId: 'v' }))).toEqual({ v: false, s: true });
    expect(soundOf(clip('v', 0, 5, { linkedClipId: 's' }), clip('s', 2, 2))).toEqual({ v: false, s: true });
    expect(soundOf(clip('v', 0, 5), clip('s', 0, 5), true)).toEqual({ v: false });
  });

  it('applies gain, and ducks audio tracks only while B-roll covers the playhead', () => {
    const effects: ClipEffects = { audio: { gainDb: -6, duckUnderBrollDb: -20 } };
    const plan = planPlayback(
      composition(
        track('A1', 'AUDIO', 1, [clip('m', 0, 10, { assetId: 'music', effects })]),
        track('V2', 'VIDEO', 2, [clip('b', 4, 2, { assetId: 'broll' })], { role: 'BROLL' }),
      ),
      assets,
    );
    const music = plan.entries.find((entry) => entry.clip.id === 'm')!;
    expect(entryGain(music, effects, plan, 1)).toBeCloseTo(0.501, 2);
    expect(entryGain(music, effects, plan, 5)).toBeCloseTo(0.0501, 3);
    expect(entryGain(music, effects, plan, 11)).toBe(0);
  });
});

describe('look', () => {
  it('leaves colours alone at the defaults', () => {
    const matrix = colorMatrix({ brightness: 0, contrast: 1, saturation: 1 });
    [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0].forEach((value, i) =>
      expect(matrix[i]).toBeCloseTo(value, 6),
    );
  });
  it('turns to equal channels with no saturation and keeps mid grey under contrast', () => {
    const [red, green] = [0, 1].map((row) =>
      colorMatrix({ brightness: 0, contrast: 1, saturation: 0 }).slice(row * 5, row * 5 + 5),
    );
    expect(red).toEqual(green);
    const row = colorMatrix({ brightness: 0, contrast: 2, saturation: 1 }).slice(0, 5);
    const grey = 112 / 219;
    expect((row[0]! + row[1]! + row[2]!) * grey + row[4]!).toBeCloseTo(grey, 6);
  });
  it('anchors the zoom where the export crops', () => {
    expect(transformStyle({ scale: 2, x: 0.25, y: 1 })).toEqual({
      transform: 'scale(2)',
      transformOrigin: '25% 100%',
    });
    expect(transformStyle({ scale: 1, x: 0.25, y: 1 })).toBeNull();
  });
  it('stores nothing for effects that are back at their defaults', () => {
    expect(
      normaliseEffects({
        transform: { scale: 1, x: 0.2, y: 0.5 },
        color: { brightness: 0, contrast: 1, saturation: 1 },
        audio: { gainDb: 0 },
      }),
    ).toBeNull();
    const captions: ClipEffects['captions'] = { preset: 'CLEAN' as never, cues: [] };
    expect(normaliseEffects({ captions, audio: { gainDb: 0 } })).toEqual({ captions });
  });
});

describe('placement', () => {
  const spans = [
    { start: 2, end: 4 },
    { start: 5, end: 8 },
  ];
  it('finds the nearest gap that fits', () => {
    expect(nearestFreeStart(spans, 0, 2)).toBe(0);
    expect(nearestFreeStart(spans, 3.8, 1)).toBe(4);
    expect(nearestFreeStart(spans, 3.8, 2)).toBe(0);
    expect(nearestFreeStart(spans, 4.5, 2)).toBe(8);
    expect(nearestFreeStart(spans, -3, 1)).toBe(0);
  });
  it('shifts a group without covering clips on any of its tracks', () => {
    const moving = [
      { start: 0, end: 2, obstacles: spans },
      { start: 0, end: 1, obstacles: [{ start: 9, end: 10 }] },
    ];
    expect(nearestFreeShift(moving, 1)).toBe(0);
    expect(nearestFreeShift(moving, 8.5)).toBe(8);
    expect(nearestFreeShift(moving, -5)).toBe(0);
  });
  it('limits trims to neighbours and to the source', () => {
    expect(neighbourLimits(spans, 4, 5)).toEqual({ min: 4, max: 5 });
    expect(neighbourLimits(spans, 8, 9)).toEqual({ min: 8, max: Number.POSITIVE_INFINITY });
    expect(sourceLimit({ kind: 'VIDEO', durationSeconds: 5.00049 })).toBe(5);
    expect(sourceLimit({ kind: 'IMAGE', durationSeconds: null })).toBe(Number.POSITIVE_INFINITY);
  });
  it('sends one edit per link group', () => {
    expect(onePerGroup(['a', 'b', 'c'], [{ clipIds: ['a', 'b'] }])).toEqual(['a', 'c']);
  });
});

describe('time', () => {
  it('formats and reads timecode', () => {
    expect(timecode(3723.5, 30)).toBe('01:02:03:15');
    expect(parseTimecode('01:02:03:15', 30)).toBeCloseTo(3723.5);
    expect(parseTimecode('3:04', 30)).toBeCloseTo(3 + 4 / 30);
    expect(parseTimecode('2.5', 30)).toBe(2.5);
    expect(parseTimecode('0:45', 30)).toBeNull();
    expect(parseTimecode('soon', 30)).toBeNull();
  });
  it('stores whole frames and whole milliseconds exactly', () => {
    expect(toTime(1 / 30, 30)).toEqual({ numerator: 1000, denominator: 30000 });
    expect(toTime(1.001, 30)).toEqual({ numerator: 30030, denominator: 30000 });
  });
  it('spaces ruler labels out at every zoom', () => {
    for (const px of [1, 8, 48, 120, 600]) expect(rulerSteps(px, 30).major * px).toBeGreaterThanOrEqual(84);
  });
});

describe('a copy without noise', () => {
  const assets = [
    { id: 'video', kind: 'VIDEO', bindingStatus: 'available' },
    { id: 'clean', kind: 'AUDIO', bindingStatus: 'available' },
  ] as LocalMediaAsset[];
  const effects: ClipEffects = { audio: { cleanAssetId: 'clean', gainDb: -6 } };

  it('plays instead of the sound of the clip, at the same moments', () => {
    const { entries } = planPlayback(composition(track('v', 'VIDEO', 0, [clip('a', 1, 2, { effects, inPoint: time(0.5) })])), assets);
    expect(entries.filter((entry) => entry.hasSound).map((entry) => [entry.clip.assetId, entry.start, entry.inPoint, entry.soundOf])).toEqual([['clean', 1, 0.5, 'a']]);
    expect(entries.filter((entry) => entry.hasPicture).map((entry) => entry.clip.assetId)).toEqual(['video']);
    expect(normaliseEffects(effects)).toEqual(effects);
  });

  it('replaces the clip on a sound track, and is silent when its file is gone', () => {
    const sound = composition(track('a', 'AUDIO', 0, [clip('a', 0, 2, { effects })]));
    expect(planPlayback(sound, assets).entries.map((entry) => [entry.clip.assetId, entry.hasSound])).toEqual([['clean', true]]);
    expect(planPlayback(sound, assets.slice(0, 1)).entries.map((entry) => entry.hasSound)).toEqual([false]);
  });
});
