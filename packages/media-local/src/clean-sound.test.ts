import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeCleanSound } from './clean-sound';
import { runBinary } from './ffmpeg';
import { probeMedia } from './probe';

describe('a copy without noise', { timeout: 60_000 }, () => {
  it('is as long as the source, much quieter in the pauses and as loud where somebody speaks', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-clean-'));
    const source = join(dir, 'talk.m4a');
    const voice = "0.25*lt(mod(t,2),1.4)*(sin(2*PI*150*t+4*sin(6*t))+0.6*sin(2*PI*300*t+8*sin(6*t))+0.4*sin(2*PI*600*t+16*sin(6*t)))*abs(sin(9*t))";
    await runBinary('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='${voice}+0.03*(random(0)-0.5)|${voice}+0.03*(random(1)-0.5)':s=44100:d=8`, source]);
    const target = join(dir, 'clean.wav');
    await writeCleanSound(source, target);
    expect(await readdir(dir)).toEqual(['clean.wav', 'talk.m4a']);
    const probe = await probeMedia(target);
    expect(probe.audioChannels).toBe(2);
    expect(probe.durationSeconds!).toBeCloseTo((await probeMedia(source)).durationSeconds!, 1);
    const level = async (path: string, from: number, seconds: number) => {
      const { stderr } = await runBinary('ffmpeg', ['-ss', String(from), '-t', String(seconds), '-i', path, '-af', 'volumedetect', '-f', 'null', '-']);
      return Number(/mean_volume: (-?[\d.]+)/.exec(stderr)![1]);
    };
    expect((await level(source, 3.5, 0.4)) - (await level(target, 3.5, 0.4))).toBeGreaterThan(12);
    expect(Math.abs((await level(source, 2, 1.3)) - (await level(target, 2, 1.3)))).toBeLessThan(1);
  });

  it('leaves nothing behind when it is stopped or there is no sound', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-clean-'));
    const source = join(dir, 'mute.mp4');
    await runBinary('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x64:d=1', '-pix_fmt', 'yuv420p', source]);
    await expect(writeCleanSound(source, join(dir, 'clean.wav'))).rejects.toThrow('no sound');
    const sound = join(dir, 'tone.wav');
    await runBinary('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=60', sound]);
    await expect(writeCleanSound(sound, join(dir, 'clean.wav'), { signal: AbortSignal.abort() })).rejects.toThrow();
    expect((await readdir(dir)).sort()).toEqual(['mute.mp4', 'tone.wav']);
    expect((await readFile(sound)).length).toBeGreaterThan(1000);
  });
});
