import { describe, expect, it } from 'vitest';
import { parseSilencedetect } from './index-media';

describe('parseSilencedetect', () => {
  it('parses ffmpeg silencedetect stderr', () => {
    const stderr = `
[silencedetect @ 0x] silence_start: 1.0
[silencedetect @ 0x] silence_end: 2.5 | silence_duration: 1.5
[silencedetect @ 0x] silence_start: 4.0
[silencedetect @ 0x] silence_end: 5.0 | silence_duration: 1.0
`;
    expect(parseSilencedetect(stderr)).toEqual([
      { startSeconds: 1, endSeconds: 2.5 },
      { startSeconds: 4, endSeconds: 5 },
    ]);
  });
});
