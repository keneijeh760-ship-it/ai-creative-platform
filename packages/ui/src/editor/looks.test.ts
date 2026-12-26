import { ClipEffects } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { normaliseEffects } from './composition';
import { LOOKS, lookOf } from './looks';

describe('looks', () => {
  it('only uses values a clip can store, and finds each look again', () => {
    expect(new Set(LOOKS.map((look) => look.id)).size).toBe(LOOKS.length);
    for (const look of LOOKS) {
      expect(ClipEffects.safeParse({ color: look.color }).success).toBe(true);
      expect(lookOf(look.color)?.id).toBe(look.id);
    }
    expect(normaliseEffects({ color: LOOKS[0]!.color })).toBeNull();
    expect(lookOf({ brightness: 0.03, contrast: 1.08, saturation: 1.45 })).toBeUndefined();
  });
});
