import { TextStyle } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { CAPTION_LOOKS, TITLE_PRESETS } from './textPresets';
import { movedTitle } from './TextLane';

describe('text on the timeline', () => {
  const title = { startSeconds: 2, durationSeconds: 3 };

  it('moves and resizes on the frame grid', () => {
    expect(movedTitle(title, 'move', 1.01, 25)).toEqual({ startSeconds: 3, durationSeconds: 3 });
    expect(movedTitle(title, 'move', -9, 25).startSeconds).toBe(0);
    expect(movedTitle(title, 'start', 1, 25)).toEqual({ startSeconds: 3, durationSeconds: 2 });
    expect(movedTitle(title, 'end', 1, 25)).toEqual({ startSeconds: 2, durationSeconds: 4 });
  });

  it('never makes text shorter than the project allows', () => {
    expect(movedTitle(title, 'end', -20, 25).durationSeconds).toBeCloseTo(0.1);
    expect(movedTitle(title, 'start', 20, 25).durationSeconds).toBeCloseTo(0.1);
  });

  it('offers only styles that can be saved', () => {
    for (const { style } of [...TITLE_PRESETS, ...CAPTION_LOOKS]) if (style) expect(TextStyle.parse(style)).toEqual(style);
  });
});
