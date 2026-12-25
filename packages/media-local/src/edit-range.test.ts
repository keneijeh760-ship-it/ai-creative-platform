import { describe, expect, it } from 'vitest';
import { parseInstructionRange, resolveEditRange } from './edit-range';

describe('edit range parsing', () => {
  it('parses from/to chat ranges', () => {
    expect(parseInstructionRange('Tighten from 2s to 5 seconds')).toEqual({
      startSeconds: 2,
      endSeconds: 5,
    });
    expect(parseInstructionRange('Cut between 1.5 and 3.25')).toEqual({
      startSeconds: 1.5,
      endSeconds: 3.25,
    });
  });

  it('prefers instruction over selection, then selection over playhead heuristics', () => {
    expect(
      resolveEditRange('from 4 to 6', {
        playheadSeconds: 10,
        selectionStartSeconds: 1,
        selectionEndSeconds: 2,
      }),
    ).toMatchObject({ startSeconds: 4, endSeconds: 6, source: 'instruction' });

    expect(
      resolveEditRange('tighten this', {
        playheadSeconds: 10,
        selectionStartSeconds: 1,
        selectionEndSeconds: 2.5,
      }),
    ).toMatchObject({ startSeconds: 1, endSeconds: 2.5, source: 'selection' });

    expect(
      resolveEditRange('fix around the playhead', { playheadSeconds: 8 }),
    ).toMatchObject({ startSeconds: 7, endSeconds: 10, source: 'playhead' });
  });
});
