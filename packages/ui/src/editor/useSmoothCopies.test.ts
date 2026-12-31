import { describe, expect, it } from 'vitest';
import type { LocalMediaAsset } from '../platform';
import { withCopies } from './useSmoothCopies';

const asset = (id: string, bindingStatus = 'available') => ({ id, bindingStatus, previewUrl: `original-${id}` }) as LocalMediaAsset;

describe('small copies for the preview', () => {
  it('stand in for the media that has one, and leave the media itself alone', () => {
    const assets = [asset('a'), asset('b'), asset('c', 'missing')];
    expect(withCopies(assets, { a: 'copy-a', c: 'copy-c' }).map((item) => item.previewUrl)).toEqual(['copy-a', 'original-b', 'original-c']);
    expect(assets[0]!.previewUrl).toBe('original-a');
    expect(withCopies(assets, {})).toBe(assets);
  });
});
