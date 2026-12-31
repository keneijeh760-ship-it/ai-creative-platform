import { describe, expect, it } from 'vitest';
import { clipLook, withLook, withTextStyle } from './savedLooks';

const place = { x: 0.2, y: 0.8, scale: 0.4 };

describe('saved looks', () => {
  it('take only what fits other clips too', () => {
    expect(clipLook({ audio: { gainDb: 3 }, layout: place, speed: 2 })).toBeNull();
    expect(clipLook({ look: {}, videoEffects: [{ id: 'key_green', amount: 1 }, { id: 'grain', amount: 0 }] })).toBeNull();
    expect(clipLook({ look: { id: 'noir' }, motion: 'zoom_in', layout: place, videoEffects: [{ id: 'key_green', amount: 1 }, { id: 'grain', amount: 0.4 }] })).toEqual({
      look: { id: 'noir' },
      motion: 'zoom_in',
      videoEffects: [{ id: 'grain', amount: 0.4 }],
    });
  });

  it('take the place of the look of a clip, and leave the rest of it alone', () => {
    const clip = { audio: { gainDb: 3 }, speed: 2, look: { id: 'noir' }, motion: 'zoom_out', videoEffects: [{ id: 'grain', amount: 1 }] };
    expect(withLook(clip, { motion: 'zoom_in' })).toEqual({ audio: { gainDb: 3 }, speed: 2, motion: 'zoom_in' });
  });

  it('keep a green screen working, and add nothing that a picture on top cannot have', () => {
    const saved = { motion: 'zoom_in', videoEffects: [{ id: 'grain', amount: 0.5 }, { id: 'split', amount: 0.5 }] };
    expect(withLook({ layout: place, videoEffects: [{ id: 'key_green', amount: 1 }] }, saved)).toEqual({
      layout: place,
      videoEffects: [{ id: 'key_green', amount: 1 }, { id: 'split', amount: 0.5 }],
    });
  });

  it('leave a text where it is', () => {
    const saved = { font: 'anton', position: { x: 0.5, y: 0.1 } };
    expect(withTextStyle({ size: 2, position: { x: 0.3, y: 0.9 } }, saved)).toEqual({ font: 'anton', position: { x: 0.3, y: 0.9 } });
    expect(withTextStyle(undefined, saved)).toEqual({ font: 'anton' });
  });
});
