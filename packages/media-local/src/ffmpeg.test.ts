import { afterEach, describe, expect, it } from 'vitest';
import { runFfmpeg, runFfprobeJson, summarizeFfmpegError } from './ffmpeg';
import { redactPrivatePaths } from './redact';

const savedPath = process.env.FFMPEG_PATH;
afterEach(() => {
  if (savedPath === undefined) delete process.env.FFMPEG_PATH;
  else process.env.FFMPEG_PATH = savedPath;
});

describe('FFmpeg error classification', { timeout: 30_000 }, () => {
  it('says "not available" only when the program cannot be found', async () => {
    process.env.FFMPEG_PATH = 'acp-no-such-ffmpeg';
    await expect(runFfmpeg(['-version'])).rejects.toThrow(/ffmpeg is not available.*FFMPEG_PATH/);
    delete process.env.FFMPEG_PATH;
    const error = await runFfmpeg([
      '-i',
      process.platform === 'win32'
        ? 'C:/Users/someone/private folder/clip.mp4'
        : '/home/someone/private folder/clip.mp4',
      '-f',
      'null',
      '-',
    ]).catch((reason: Error) => reason);
    expect((error as Error).message).toMatch(/no such file/i);
    expect((error as Error).message).not.toMatch(/someone|not available/);
    await expect(runFfprobeJson('does-not-exist.mp4')).rejects.toThrow(/no such file/i);
  });

  it('reports a cancel as a cancel and stops the process', async () => {
    const controller = new AbortController();
    const started = Date.now();
    const running = runFfmpeg(['-re', '-f', 'lavfi', '-i', 'testsrc=d=60', '-f', 'null', '-'], {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 200);
    await expect(running).rejects.toThrow('FFmpeg operation cancelled');
    expect(Date.now() - started).toBeLessThan(10_000);
    await expect(runFfmpeg(['-version'], { signal: controller.signal })).rejects.toThrow('cancelled');
  });

  it('keeps the specific line and hides private paths', () => {
    const file = process.platform === 'win32' ? 'C:\\Users\\Jane Doe\\a b.mp4' : '/home/jane/a b.mp4';
    const stderr = [
      '[mov @ 0x1] moov atom not found',
      '[in#0 @ 0x2] Error opening input: Invalid data found',
      `Error opening input file ${file}.`,
      'Error opening input files: Invalid data found',
      'Conversion failed!',
    ].join('\n');
    expect(summarizeFfmpegError(stderr, ['-i', file])).toBe('Error opening input: Invalid data found');
    const hinted = 'Error opening input: Protocol not found\nDid you mean file:x:/a.mp4?';
    expect(summarizeFfmpegError(hinted)).toBe('Error opening input: Protocol not found');
    expect(redactPrivatePaths('Failed at C:\\Users\\Jane Doe\\x.mp4: denied')).toBe(
      'Failed at [local-path]: denied',
    );
    expect(redactPrivatePaths('see https://example.com/a')).toBe('see https://example.com/a');
  });
});
