import { describe, expect, it } from 'vitest';
import type { CompositionView } from '@acp/contracts';
import {
  collectSnapTargets,
  fitPxPerSec,
  snapTimelineSeconds,
  zoomAroundPlayhead,
  zoomBy,
} from './localTimelineMath';

const composition: CompositionView = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Main',
  frameRate: { numerator: 30, denominator: 1 },
  width: 1920,
  height: 1080,
  tracks: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'VIDEO',
      role: 'PRIMARY_VIDEO',
      name: 'V1',
      sortIndex: 0,
      muted: false,
      locked: false,
      clips: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          trackId: '22222222-2222-4222-8222-222222222222',
          assetId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          linkedClipId: null,
          sortIndex: 0,
          start: { numerator: 2, denominator: 1 },
          duration: { numerator: 2, denominator: 1 },
          inPoint: { numerator: 0, denominator: 1 },
          outPoint: null,
          label: 'A',
          effects: null,
        },
        {
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          trackId: '22222222-2222-4222-8222-222222222222',
          assetId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          linkedClipId: null,
          sortIndex: 1,
          start: { numerator: 6, denominator: 1 },
          duration: { numerator: 1, denominator: 1 },
          inPoint: { numerator: 0, denominator: 1 },
          outPoint: null,
          label: 'B',
          effects: null,
        },
      ],
    },
  ],
};

describe('local timeline snapping and navigation', () => {
  it('snaps to the playhead, clip edges and origin, and stores rational time', () => {
    const targets = collectSnapTargets(composition, 3.5, ['cccccccc-cccc-4ccc-8ccc-cccccccccccc']);
    expect(snapTimelineSeconds({ seconds: 0.05, pxPerSec: 48, targets, enabled: true }).target?.kind).toBe('origin');
    expect(snapTimelineSeconds({ seconds: 3.52, pxPerSec: 48, targets, enabled: true }).target?.kind).toBe('playhead');
    expect(snapTimelineSeconds({ seconds: 2.04, pxPerSec: 48, targets, enabled: true }).rational).toEqual({ numerator: 2000, denominator: 1000 });
    expect(snapTimelineSeconds({ seconds: 4.05, pxPerSec: 48, targets, enabled: true }).target?.kind).toBe('clip-end');
  });

  it('ignores the dragged clip, respects disable, and changes tolerance with zoom', () => {
    const targets = collectSnapTargets(composition, 10, ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);
    expect(snapTimelineSeconds({ seconds: 2.05, pxPerSec: 48, targets, enabled: true }).target).toBeNull();
    expect(snapTimelineSeconds({ seconds: 0.05, pxPerSec: 48, targets, enabled: false }).seconds).toBe(0.05);
    expect(snapTimelineSeconds({ seconds: 0.3, pxPerSec: 16, targets, enabled: true }).target?.kind).toBe('origin');
    expect(snapTimelineSeconds({ seconds: 0.3, pxPerSec: 96, targets, enabled: true }).target).toBeNull();
  });

  it('holds a snap until the pointer leaves the release threshold', () => {
    const targets = collectSnapTargets(composition, 10);
    const first = snapTimelineSeconds({ seconds: 2.02, pxPerSec: 48, targets, enabled: true });
    const held = snapTimelineSeconds({ seconds: 2.2, pxPerSec: 48, targets, enabled: true, previous: first.target });
    expect(held.seconds).toBe(2);
    const released = snapTimelineSeconds({ seconds: 2.4, pxPerSec: 48, targets, enabled: true, previous: first.target });
    expect(released.seconds).toBe(2.4);
  });

  it('zooms, fits content, and keeps zoom from mutating creative times', () => {
    expect(zoomBy(48, 1)).toBeGreaterThan(48);
    expect(zoomBy(48, -1)).toBeLessThan(48);
    expect(fitPxPerSec(20, 800)).toBeGreaterThan(8);
    const zoomed = zoomAroundPlayhead({ pxPerSec: 48, nextPxPerSec: 96, playheadSeconds: 4, scrollLeft: 40, viewportWidth: 400 });
    expect(zoomed.pxPerSec).toBe(96);
    expect(zoomed.scrollLeft).toBeGreaterThanOrEqual(0);
  });

  it('collects snap targets quickly for a large timeline', () => {
    const large: CompositionView = {
      ...composition,
      tracks: [
        {
          ...composition.tracks[0]!,
          clips: Array.from({ length: 800 }, (_, index) => ({
            ...composition.tracks[0]!.clips[0]!,
            id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, '0')}`,
            start: { numerator: index, denominator: 1 },
          })),
        },
      ],
    };
    const started = performance.now();
    const targets = collectSnapTargets(large, 12);
    for (let i = 0; i < 200; i += 1) snapTimelineSeconds({ seconds: i / 10, pxPerSec: 48, targets, enabled: true });
    expect(performance.now() - started).toBeLessThan(250);
    expect(targets.length).toBeGreaterThan(800);
  });
});
