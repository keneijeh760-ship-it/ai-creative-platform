import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runBinary, runFfmpeg } from './ffmpeg';
import { buildMediaIndex, MAX_INDEX_FRAMES, parseSilencedetect } from './index-media';
import { extractWaveform } from './waveform';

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

  it('keeps pairs aligned after a negative start and closes a silence at the end of the file', () => {
    const stderr = 'silence_start: -0.0013\nsilence_end: 1.5 | x\nsilence_start: 3\n';
    expect(parseSilencedetect(stderr, 4)).toEqual([
      { startSeconds: 0, endSeconds: 1.5 },
      { startSeconds: 3, endSeconds: 4 },
    ]);
  });
});

describe('indexing real media', { timeout: 60_000 }, () => {
  let root = '';
  beforeAll(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'acp-index-'));
    // Luma rises with time, so each sampled frame shows when it was taken. Sound: 1 s tone, then silence.
    const video = ['-f', 'lavfi', '-i', "color=black:s=64x64:r=10:d=200,geq=lum='16+T':cb=128:cr=128"];
    const audio = ['-f', 'lavfi', '-i', 'sine=d=1,apad=whole_dur=200'];
    await runFfmpeg([
      '-y',
      ...video,
      ...audio,
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '10',
      '-c:a',
      'aac',
      join(root, 'long.mp4'),
    ]);
    await runFfmpeg([
      '-y',
      '-ss',
      '0',
      '-i',
      join(root, 'long.mp4'),
      '-t',
      '6',
      '-an',
      '-c:v',
      'libx264',
      '-crf',
      '10',
      join(root, 'short.mp4'),
    ]);
  }, 60_000);
  afterAll(() => fs.rm(root, { recursive: true, force: true }));

  const luma = async (path: string) =>
    (
      await runBinary('ffmpeg', [
        '-v',
        'error',
        '-i',
        path,
        '-vf',
        'scale=1:1,format=gray',
        '-f',
        'rawvideo',
        '-',
      ])
    ).stdout[0]!;

  it('samples the whole source evenly with accurate times', async () => {
    const index = await buildMediaIndex({
      assetId: 'long',
      absolutePath: join(root, 'long.mp4'),
      cacheDir: root,
    });
    expect(index.frames).toHaveLength(MAX_INDEX_FRAMES);
    expect(index.frames.at(-1)!.timeSeconds).toBeGreaterThan(195);
    const first = await luma(index.frames[0]!.absolutePath);
    const last = await luma(index.frames.at(-1)!.absolutePath);
    // One luma step per second; JPEG stores full range, hence the 255/219 stretch.
    expect(Math.abs(((last - first) * 219) / 255 - index.frames.at(-1)!.timeSeconds)).toBeLessThan(4);
    expect(index.silenceRanges).toHaveLength(1);
    expect(index.silenceRanges[0]!.endSeconds).toBeGreaterThan(199);
    expect(index.keepRanges).toHaveLength(1);
  });

  it('indexes a clip without sound', async () => {
    const index = await buildMediaIndex({
      assetId: 'short',
      absolutePath: join(root, 'short.mp4'),
      cacheDir: root,
    });
    expect(index.frames.map((frame) => frame.timeSeconds)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(index.silenceRanges).toEqual([]);
    expect(await extractWaveform(join(root, 'short.mp4'))).toBeNull();
  });

  it('reduces sound to evenly spaced peaks', async () => {
    const waveform = (await extractWaveform(join(root, 'long.mp4')))!;
    expect(waveform.durationSeconds).toBeCloseTo(200, 0);
    expect(waveform.peaks.length).toBe(4000);
    expect(Math.max(...waveform.peaks.slice(0, 18))).toBeGreaterThan(0.05);
    expect(Math.max(...waveform.peaks.slice(25))).toBeLessThan(0.01);
  });
});
