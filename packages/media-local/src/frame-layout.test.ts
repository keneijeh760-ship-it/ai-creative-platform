import { describe, expect, it } from 'vitest';
import { buildAssDocument } from './captions-ass';
import { captionLayout, fillScale, FRAME_SHAPES, frameShape, wrapCaption } from './frame-layout';

const wide = frameShape('16:9')!;
const vertical = frameShape('9:16')!;
const square = frameShape('1:1')!;

describe('frame layout', () => {
  it('finds the zoom that covers the frame', () => {
    expect(fillScale(wide, wide)).toBe(1);
    expect(fillScale({ width: 3840, height: 2160 }, wide)).toBe(1);
    expect(fillScale(wide, vertical)).toBe(3.17);
    expect(fillScale(vertical, wide)).toBe(3.17);
    expect(fillScale(wide, square)).toBe(1.78);
    expect(fillScale({ width: 1440, height: 1080 }, square)).toBe(1.34);
    // The stored zoom stops at 4, so an extremely wide picture keeps thin bars.
    expect(fillScale({ width: 2560, height: 1080 }, vertical)).toBe(4);
  });

  it('keeps the caption styles of wide projects and moves them clear of the app buttons in vertical ones', () => {
    const cues = [{ startSeconds: 0, endSeconds: 1, text: 'Hi' }];
    const styles = (frame?: { width: number; height: number }) =>
      buildAssDocument([{ preset: 'hormozi_pop', cues }, { preset: 'clean_lower', cues }], frame)
        .split('\n')
        .filter((line) => /^(Style|PlayRes)/.test(line));
    expect(styles()).toEqual([
      'PlayResX: 1920',
      'PlayResY: 1080',
      'Style: Hormozi,Montserrat Black,80,&H00FFFFFF,&H000000FF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,4,2,2,80,80,120,1',
      'Style: CleanLower,Inter,45,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,40,40,60,1',
    ]);
    expect(styles({ width: 160, height: 90 })).toEqual(styles());
    expect(styles(vertical).slice(0, 2)).toEqual(['PlayResX: 1080', 'PlayResY: 1920']);
    for (const preset of ['hormozi_pop', 'clean_lower'] as const) {
      expect(captionLayout(preset, vertical).bottom).toBeGreaterThanOrEqual(1920 * 0.35);
      for (const shape of FRAME_SHAPES) {
        const layout = captionLayout(preset, shape);
        expect(layout.frameWidth - 2 * layout.side).toBeGreaterThan(700);
      }
    }
  });

  it('breaks lines like libass: fills them, then evens them out', () => {
    const measure = (line: string) => line.length;
    expect(wrapCaption('one two', 20, measure)).toEqual(['one two']);
    expect(wrapCaption('aaaa bbbb cccc dddd', 14, measure)).toEqual(['aaaa bbbb', 'cccc dddd']);
    expect(wrapCaption('first\nsecond', 20, measure)).toEqual(['first', 'second']);
    expect(wrapCaption('unbreakablelongword ok', 10, measure)).toEqual(['unbreakablelongword', 'ok']);
  });
});
