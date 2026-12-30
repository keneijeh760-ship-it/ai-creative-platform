import { LocalTimelineEditAction } from '@acp/contracts';
import { expect, it } from 'vitest';
import type { CompositionView } from '@acp/contracts';
import { placeRecording } from './placeRecording';
import type { SavedPart } from './types';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const part = (role: SavedPart['role'], n: number, durationSeconds: number) => ({ role, asset: { id: id(n), durationSeconds, width: 480, height: 480 } }) as SavedPart;
const clip = (start: number, seconds: number) => ({ start: { numerator: start, denominator: 1 }, duration: { numerator: seconds, denominator: 1 } });
const composition = {
  width: 1080,
  height: 1920,
  tracks: [
    { role: 'PRIMARY_VIDEO', clips: [clip(0, 4)] },
    { role: 'BROLL', clips: [clip(3, 3)] },
  ],
} as unknown as CompositionView;

it('puts a recording after the last clip, and a camera over its screen for as long as both last', () => {
  expect(placeRecording([part('camera', 1, 5)], composition).start).toBe(4);
  const { actions, start } = placeRecording([part('camera', 1, 5.25), part('screen', 2, 5)], composition);
  expect(start).toBe(6);
  expect(actions.map((action) => LocalTimelineEditAction.parse(action).type)).toEqual(['AddClip', 'InsertOnTop']);
  expect(actions[0]).toMatchObject({ assetId: id(2) });
  expect(actions[1]).toMatchObject({ assetId: id(1), outPoint: { numerator: 5000, denominator: 1000 } });
});
