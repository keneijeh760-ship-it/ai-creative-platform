import type { ClipEffects } from '@acp/contracts';
import { ClipEffects as Schema } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { fullFrameLayout, keyNear, withKey, withoutKey, withoutKeys } from './keyframes';

describe('keyframes', () => {
  it('starts from what a zoomed clip shows', () => {
    // At zoom 2 with the left edge in view, the picture's middle is at the right edge of the frame.
    expect(fullFrameLayout({ scale: 2, x: 0, y: 0.5 })).toEqual({ x: 1, y: 0.5, scale: 2 });
    expect(fullFrameLayout(undefined)).toEqual({ x: 0.5, y: 0.5, scale: 1 });
  });

  it('adds keys in order, changes the one at the playhead and keeps the rest of the moment', () => {
    let effects: ClipEffects = withKey({}, 2, { x: 1 });
    effects = withKey(effects, 0, { x: 0 });
    effects = withKey(effects, 1);
    expect(effects.keyframes!.map(({ at, x }) => [at, x])).toEqual([[0, 0], [1, 0.5], [2, 1]]);
    effects = withKey(effects, 1.01, { opacity: 0.4 });
    expect(effects.keyframes).toHaveLength(3);
    expect(keyNear(effects.keyframes, 1)).toMatchObject({ at: 1, x: 0.5, opacity: 0.4 });
    expect(Schema.safeParse(effects).success).toBe(true);
  });

  it('leaves the picture where it was when the keys go', () => {
    const effects = withKey(withKey({ layout: { x: 0.2, y: 0.5, scale: 1, rotation: 10 } }, 0), 2, { x: 0.8 });
    expect(withoutKeys(effects, 1)).toEqual({ layout: { x: 0.5, y: 0.5, scale: 1, rotation: 10, opacity: 1 } });
    expect(withoutKey(withoutKey(effects, 0), 2)).toEqual({ layout: { x: 0.8, y: 0.5, scale: 1, rotation: 10, opacity: 1 } });
  });

  it('stops at the most a clip can hold', () => {
    let effects: ClipEffects = {};
    for (let i = 0; i < 70; i++) effects = withKey(effects, i);
    expect(effects.keyframes).toHaveLength(60);
  });
});
