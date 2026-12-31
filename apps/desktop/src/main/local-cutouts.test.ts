import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { LocalMediaAsset } from '../shared/bridge';
import { LocalCutouts } from './local-cutouts';

const dir = mkdtempSync(join(tmpdir(), 'acp-cutouts-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const project = '6f1f3c4e-0d3f-4a52-9c1c-0f6d2f0c0a01';
const assetId = '6f1f3c4e-0d3f-4a52-9c1c-0f6d2f0c0a02';
const video = join(dir, 'a.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=1', '-pix_fmt', 'yuv420p', video]);

const kept: string[][] = [];
const make = () =>
  new LocalCutouts(
    dir,
    async () => ({ absolutePath: video, fileName: 'a.mp4', kind: 'VIDEO', frameRate: '30/1', durationSeconds: 1 }),
    async (_project, files) => {
      kept.push(files);
      return [{ id: assetId } as LocalMediaAsset];
    },
  );
const folders = () => (existsSync(join(dir, project, 'people')) ? readdirSync(join(dir, project, 'people')) : []);

test('a mask is made from the pictures and handed to the project', async () => {
  const cutouts = make();
  const { jobId, frames } = await cutouts.begin(project, { assetId, startSeconds: 0.5, seconds: 0.5 });
  assert.equal(frames, 15);
  let seen = 0;
  for (let pictures = await cutouts.next(jobId); pictures; pictures = await cutouts.next(jobId)) {
    const count = pictures.length / (256 * 256 * 4);
    seen += count;
    await cutouts.write(jobId, new Uint8Array(count * 256 * 256).fill(255));
  }
  assert.equal(seen, 15);
  assert.equal((await cutouts.finish(jobId)).id, assetId);
  assert.ok(existsSync(kept[0]![0]!));
  assert.throws(() => cutouts.next(jobId), /was stopped/);
});

test('stopping leaves no files, and nonsense is refused', async () => {
  const cutouts = make();
  const before = folders().length;
  const { jobId } = await cutouts.begin(project, { assetId, startSeconds: 0, seconds: 1 });
  assert.equal(folders().length, before + 1);
  assert.throws(() => cutouts.write(jobId, new Uint8Array(16 * 256 * 256)), /Invalid mask/);
  assert.throws(() => cutouts.next(project), /was stopped/);
  await cutouts.cancel(jobId);
  assert.equal(folders().length, before);
  await assert.rejects(cutouts.begin(project, { assetId: '../a', startSeconds: 0, seconds: 1 }), /Invalid media id/);
  await assert.rejects(cutouts.begin(project, { assetId, startSeconds: -1, seconds: 1 }));
  await assert.rejects(cutouts.begin(project, { assetId, startSeconds: 0, seconds: 0 }));
});
