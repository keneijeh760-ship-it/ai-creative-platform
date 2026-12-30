import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runBinary, runFfmpeg } from './ffmpeg';
import { writeFinishedRecording } from './finish-recording';
import { probeMedia } from './probe';
import { cornerLayout, parseRecordingParts, recordingSize } from './recording';

describe('recordings', () => {
  it('cuts the chosen shape from the middle, in even sizes', () => {
    expect(recordingSize({ width: 1920, height: 1080 }, '9:16')).toEqual({ width: 608, height: 1080 });
    expect(recordingSize({ width: 1080, height: 1920 }, '16:9')).toEqual({ width: 1080, height: 608 });
    expect(recordingSize({ width: 640, height: 480 }, '1:1')).toEqual({ width: 480, height: 480 });
    expect(recordingSize({ width: 1367, height: 769 }, null)).toEqual({ width: 1366, height: 768 });
  });

  it('keeps the camera inside every frame shape', () => {
    for (const frame of [{ width: 1920, height: 1080 }, { width: 1080, height: 1920 }]) {
      const { x, y, scale } = cornerLayout({ width: 480, height: 480 }, frame);
      const half = (Math.min(frame.width, frame.height) * scale) / 2;
      expect(x * frame.width + half).toBeLessThan(frame.width);
      expect(y * frame.height + half).toBeLessThan(frame.height);
    }
  });

  it('refuses parts it does not know', () => {
    const part = { role: 'camera', mimeType: 'video/webm', shape: '9:16', sound: true };
    expect(parseRecordingParts([part])).toEqual([part]);
    for (const bad of [null, [], [part, part], [{ ...part, role: '../x' }], [{ ...part, mimeType: 'text/html' }], [{ ...part, shape: '2:1' }]])
      expect(() => parseRecordingParts(bad)).toThrow('Invalid recording');
  });

  it('finishes a cut-off recording with missing frames, in step with its sound', { timeout: 60_000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-raw-'));
    const raw = join(dir, 'camera.part');
    // White from 2 s to 2.5 s with a tone at the same time. Frames are left out, and none come after 3 s.
    await runFfmpeg([
      ...['-y', '-f', 'lavfi', '-i', "color=black:s=640x480:r=30:d=5,geq=lum='if(between(T,2,2.49),235,16)':cb=128:cr=128,select='lt(t,3)*not(mod(floor(n/4),3))'"],
      ...['-f', 'lavfi', '-i', "aevalsrc='if(between(t,2,2.5),0.5*sin(2*PI*800*t),0)':s=48000:d=5"],
      ...['-fps_mode', 'vfr', '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libopus', '-live', '1', '-f', 'webm', raw],
    ]);
    const bytes = await readFile(raw);
    await writeFile(raw, bytes.subarray(0, Math.floor(bytes.length * 0.97)));
    const target = join(dir, 'Camera 1.mp4');
    const seen: number[] = [];
    await writeFinishedRecording(raw, target, { shape: '1:1', sound: true }, { onProgress: (part) => seen.push(part) });
    const facts = await probeMedia(target);
    expect(facts).toMatchObject({ width: 480, height: 480, frameRate: '30', codec: 'h264', hasAudio: true });
    expect(facts.durationSeconds).toBeGreaterThan(4.5);
    const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-i', target, '-vf', 'scale=1:1,format=gray', '-f', 'rawvideo', '-']);
    expect(stdout.length).toBe(Math.round(facts.durationSeconds! * 30));
    expect(Math.abs(stdout.findIndex((value) => value > 128) / 30 - 2)).toBeLessThan(0.15);
    const { stderr } = await runBinary('ffmpeg', ['-i', target, '-af', 'silencedetect=n=-40dB:d=0.5', '-f', 'null', '-']);
    expect(Math.abs(Number(/silence_end: ([\d.]+)/.exec(stderr)![1]) - 2)).toBeLessThan(0.05);
    expect(await readdir(dir)).toHaveLength(2);

    await writeFinishedRecording(raw, target, { shape: null, sound: false });
    expect(await probeMedia(target)).toMatchObject({ width: 640, height: 480, hasAudio: false });
  });
});
