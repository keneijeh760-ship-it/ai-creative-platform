import type { ClipView } from '@acp/contracts';
import { expect, it } from 'vitest';
import { personAbove, withCutout } from './PersonFields';

const cutout = { maskAssetId: '6f1f3c4e-0d3f-4a52-9c1c-0f6d2f0c0a01', startSeconds: 0, seconds: 4 };

it('keeps the framing of a zoomed clip when the person is cut out', () => {
  const { layout, transform, frame, background } = withCutout({ transform: { scale: 2, x: 1, y: 0.5 }, frame: { shadow: 1 }, background: { color: '#ffffff' } }, cutout);
  expect(layout).toEqual({ x: 0, y: 0.5, scale: 2 });
  expect([transform, frame, background]).toEqual([undefined, undefined, undefined]);
});

it('puts only the person above: same moment and speed, no captions, no second voice', () => {
  const time = { numerator: 1, denominator: 1 };
  const clip = { id: 'a', trackId: 't', assetId: 'b', linkedClipId: null, sortIndex: 0, start: time, duration: time, inPoint: time, outPoint: null, label: null, effects: { speed: 2, audio: { gainDb: 3, cleanAssetId: 'c' }, captions: {} } } as unknown as ClipView;
  const copy = personAbove(clip, cutout);
  expect(copy.effects).toEqual({ speed: 2, audio: { gainDb: -40 }, layout: { x: 0.5, y: 0.5, scale: 1 }, cutout });
  expect(copy).toMatchObject({ trackId: 't', trackKind: 'VIDEO', start: time, inPoint: time });
});
