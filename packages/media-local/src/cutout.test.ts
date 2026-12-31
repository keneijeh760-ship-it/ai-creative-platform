import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanMask, CUTOUT_FRAME_BYTES, maskCovers, maskRate, maskSecond, timeLeft } from './cutout';
import { CutoutJob } from './cutout-file';
import { runBinary, runFfmpeg } from './ffmpeg';

let root = '';
beforeAll(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'acp-cutout-'));
  // Gets brighter by 8 with every frame, so each frame can be told from the others.
  await runFfmpeg(['-y', '-f', 'lavfi', '-i', 'nullsrc=s=320x180:r=25:d=1.2,format=gray,geq=lum=8*N,scale=out_range=tv,format=yuv420p', join(root, 'steps.mp4')]);
});
afterAll(() => fs.rm(root, { recursive: true, force: true }));

describe('the mask of a person', () => {
  it('follows the source time and stays on its edges', () => {
    const cutout = { maskAssetId: 'a', startSeconds: 2, seconds: 3 };
    expect([1, 2, 3.5, 9].map((second) => maskSecond(cutout, second))).toEqual([0, 0, 1.5, 2.999]);
    expect([maskCovers(cutout, 2, 5), maskCovers(cutout, 1, 4), maskCovers(cutout, 3, 6)]).toEqual([true, false, false]);
  });
  it('has the frames of the source, up to 30 a second', () => {
    expect([24, 30, 60, 50, 120, null].map(maskRate)).toEqual([24, 30, 30, 25, 30, 30]);
  });
  it('drops faint doubt on both sides', () => {
    const mask = new Uint8Array(4);
    cleanMask(new Float32Array([1, 0.8, 0.15, 0]), mask);
    expect([...mask]).toEqual([0, 0, 255, 255]);
  });
  it('says how long is left in plain words', () => {
    expect([10, 70, 600, 5400].map(timeLeft)).toEqual(['less than a minute left', 'about 1 minute left', 'about 10 minutes left', 'about 1.5 hours left']);
  });
  it('gives out the right source frames and writes one mask frame for each', async () => {
    const target = join(root, 'mask.mp4');
    const job = await CutoutJob.open(join(root, 'steps.mp4'), target, { startSeconds: 0.4, seconds: 0.72, fps: 25 });
    expect(job.frames).toBe(18);
    const seen: number[] = [];
    for (let group; (group = await job.next()); ) {
      const count = group.length / CUTOUT_FRAME_BYTES / 4;
      const masks = new Uint8Array(count * CUTOUT_FRAME_BYTES);
      for (let i = 0; i < count; i++) {
        const value = group[i * CUTOUT_FRAME_BYTES * 4 + CUTOUT_FRAME_BYTES * 2]!;
        seen.push(Math.round(value / 8));
        masks.fill(value, i * CUTOUT_FRAME_BYTES, (i + 1) * CUTOUT_FRAME_BYTES);
      }
      await job.write(masks);
    }
    expect(seen).toEqual(Array.from({ length: 18 }, (_, i) => i + 10));
    await job.finish();
    const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-i', target, '-vf', 'scale=1:1:in_range=tv:out_range=pc,format=gray', '-f', 'rawvideo', '-']);
    expect([...stdout].map((value) => Math.round(value / 8))).toEqual(seen);
  });
  it('leaves nothing behind when stopped', async () => {
    const job = await CutoutJob.open(join(root, 'steps.mp4'), join(root, 'stopped.mp4'), { startSeconds: 0, seconds: 1, fps: 25 });
    await job.next();
    await job.stop();
    await expect(job.next()).rejects.toThrow();
    expect((await fs.readdir(root)).filter((name) => name.startsWith('stopped'))).toEqual([]);
  });
});
