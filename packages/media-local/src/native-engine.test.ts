import { describe, expect, it } from 'vitest';
import { runFfmpeg } from './ffmpeg';
import {
  AvFoundationMediaEngine,
  FfmpegMediaEngine,
  Media3MediaEngine,
  getMediaEngine,
} from './native-engine';

describe('M16 media engine boundary', () => {
  it('defaults to the desktop FFmpeg engine with software encode args', async () => {
    const engine = getMediaEngine();
    expect(engine.id).toBe('ffmpeg-desktop');
    const caps = await engine.capabilities();
    expect(caps.platform).toBe('desktop');
    expect(caps.supportsProxyGeneration).toBe(true);
    expect(caps.supportsBackgroundExport).toBe(true);
    const args = await engine.encodeVideoArgs({ preferHardware: false });
    const { stdout } = await runFfmpeg(['-encoders']);
    // The installed app has an FFmpeg without libx264. There the encoder of Windows does the work.
    const expected = stdout.includes(' libx264 ') ? ['-c:v', 'libx264'] : ['-c:v', 'h264_mf', '-rate_control', 'quality'];
    expect(args.slice(0, expected.length)).toEqual(expected);
  });

  it('exposes mobile adapter contracts without implementing encode on desktop', async () => {
    const ios = new AvFoundationMediaEngine();
    const android = new Media3MediaEngine();
    expect((await ios.capabilities()).mobileAdapter).toBe('avfoundation');
    expect((await android.capabilities()).mobileAdapter).toBe('media3');
    await expect(ios.encodeVideoArgs()).rejects.toThrow(/not implemented/);
    await expect(android.encodeVideoArgs()).rejects.toThrow(/not implemented/);
  });

  it('keeps FFmpeg engine constructible', () => {
    expect(new FfmpegMediaEngine().id).toBe('ffmpeg-desktop');
  });
});
