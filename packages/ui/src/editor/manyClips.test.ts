import { describe, expect, it } from 'vitest';
import { withMove } from './keyframes';
import { sharedChange } from './manyClips';

describe('one change for several clips', () => {
  it('carries over what was changed and leaves the rest of each clip alone', () => {
    const color = (exposure: number, contrast: number) => ({ brightness: exposure, contrast, saturation: 1 });
    const change = sharedChange({ color: color(0, 1) }, { color: color(0.3, 1) })!;
    expect(change({ color: color(0, 1.4), look: { id: 'noir' }, audio: { gainDb: 3 } })).toEqual({ color: color(0.3, 1.4), look: { id: 'noir' }, audio: { gainDb: 3 } });
    expect(sharedChange({ look: { id: 'noir' } }, {})!({ look: { id: 'silver', strength: 0.5 } })).toEqual({ look: { strength: 0.5 } });
    const glow = sharedChange({ videoEffects: [{ id: 'grain', amount: 0.2 }] }, { videoEffects: [{ id: 'grain', amount: 0.2 }, { id: 'glow', amount: 0.5 }, { id: 'key_green', amount: 0.5 }] })!;
    expect(glow({ videoEffects: [{ id: 'blur', amount: 0.1 }] })).toEqual({ videoEffects: [{ id: 'blur', amount: 0.1 }, { id: 'glow', amount: 0.5 }] });
  });

  it('knows what belongs to one clip only, and makes room for a move', () => {
    expect(sharedChange({}, { transform: { scale: 2, x: 0.5, y: 0.5 }, audio: { gainDb: 2 } })).toBeNull();
    const moved = sharedChange({}, withMove({}, 'in', 'pop'))!({ transform: { scale: 2, x: 0.5, y: 0.5 } });
    expect(moved.moves).toEqual({ in: { id: 'pop', seconds: 0.5 } });
    expect(moved.layout).toEqual({ x: 0.5, y: 0.5, scale: 2 });
    expect(sharedChange({}, { motion: 'zoom_in' })!({ layout: { x: 0.5, y: 0.5, scale: 1 } })).toEqual({ layout: { x: 0.5, y: 0.5, scale: 1 } });
  });
});
