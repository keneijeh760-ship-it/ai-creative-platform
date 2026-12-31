import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, copyFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { promisify } from 'node:util';
import type { CompositionView } from '@acp/contracts';
import { probeMedia } from '@acp/media-local';
import { LocalMediaStore } from './local-media';

const run = promisify(execFile);
const PROJECT = '11111111-1111-4111-8111-111111111111';

const time = (numerator: number) => ({ numerator, denominator: 1 });
/** The color in the middle of the first picture. */
async function colorOf(path: string): Promise<number[]> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'crop=iw/4:ih/4,scale=1:1:flags=area,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' });
  return [...stdout];
}

it('exports the original, also when the copy shows something else', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'acp-copies-'));
  const [red, blue] = await Promise.all(
    ['red', 'blue'].map(async (color) => {
      const path = join(dir, `${color}.mp4`);
      await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `color=c=${color}:size=1280x720:rate=30:duration=1`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path]);
      return path;
    }),
  );
  const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
  await store.init();
  const [asset] = await store.importPaths(PROJECT, [red!]);
  for (let i = 0; i < 300 && (await store.smoothCopies(PROJECT, true)).ready.length === 0; i++) await new Promise((next) => setTimeout(next, 100));
  await copyFile(blue!, store.getCopyPath(asset!.id)!);
  assert.deepEqual(await store.smoothCopies(PROJECT, true), { ready: [asset!.id], waiting: 0 });

  const clip = { id: 'clip', trackId: 'v1', assetId: asset!.id, linkedClipId: null, sortIndex: 0, start: time(0), duration: time(1), inPoint: time(0), outPoint: null, label: null, effects: null };
  const composition: CompositionView = { id: 'c', name: 'Copy', frameRate: time(30), width: 320, height: 180, tracks: [{ id: 'v1', kind: 'VIDEO', role: 'PRIMARY_VIDEO', name: 'V1', sortIndex: 0, muted: false, locked: false, clips: [clip] }] };
  const { id } = await store.startCompositionRender(PROJECT, 1, composition);
  for (let i = 0; i < 300 && store.getRenderJob(id)!.status === 'RUNNING'; i++) await new Promise((next) => setTimeout(next, 200));
  assert.equal(store.getRenderJob(id)!.status, 'SUCCEEDED', store.getRenderJob(id)!.error ?? '');
  const [r, , b] = await colorOf(store.getPreviewPath(id)!);
  assert.ok(r! > 180 && b! < 60, `red ${r}, blue ${b}`);
  store.shutdown();
});

it('makes small copies of large videos only while that is on, and leaves the original in place', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'acp-copies-'));
  const files = [];
  for (const [name, size] of [['large', '1920x1080'], ['little', '640x360']]) {
    files.push(join(dir, `${name}.mp4`));
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=30:duration=1`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', files.at(-1)!]);
  }
  const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
  await store.init();
  const [large] = await store.importPaths(PROJECT, files);
  assert.deepEqual(await store.smoothCopies(PROJECT, false), { ready: [], waiting: 0 });
  await store.indexAsset(PROJECT, large!.id);
  assert.equal(store.get(large!.id)!.indexStatus, 'ready');
  await assert.rejects(access(store.getCopyPath(large!.id)!), 'nothing is made while it is off');

  let state = await store.smoothCopies(PROJECT, true);
  assert.deepEqual(state, { ready: [], waiting: 1 });
  for (let i = 0; i < 300 && state.waiting > 0; i++) {
    await new Promise((next) => setTimeout(next, 100));
    state = await store.smoothCopies(PROJECT, true);
  }
  assert.deepEqual(state, { ready: [large!.id], waiting: 0 });
  assert.equal((await probeMedia(store.getCopyPath(large!.id)!)).width, 960);
  assert.equal(store.get(large!.id)!.absolutePath, files[0]);
  assert.equal(store.getCopyPath('../../secret'), null);
  store.shutdown();
});
