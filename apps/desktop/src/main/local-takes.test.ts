import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { probeMedia, runFfmpeg } from '@acp/media-local';
import { LocalTakes } from './local-takes';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const TAKE = '22222222-2222-4222-8222-222222222222';
const camera = { role: 'camera', mimeType: 'video/webm', shape: '1:1', sound: true };

async function pieces(dir: string): Promise<Uint8Array[]> {
  const file = join(dir, 'raw.webm');
  await runFfmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x240:r=30:d=2', '-f', 'lavfi', '-i', 'sine=d=2', '-c:v', 'libvpx', '-c:a', 'libopus', '-live', '1', '-f', 'webm', file]);
  const bytes = new Uint8Array(await readFile(file));
  return [bytes.subarray(0, 9000), bytes.subarray(9000)];
}

it('keeps what was written when the app closed, and finishes it later', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'acp-take-'));
  const [first, second] = await pieces(dir);
  const before = new LocalTakes(join(dir, 'recordings'));
  await before.begin(PROJECT, TAKE, [camera]);
  await before.append(PROJECT, TAKE, 'camera', first);
  await before.append(PROJECT, TAKE, 'camera', second);

  const takes = new LocalTakes(join(dir, 'recordings'));
  assert.deepEqual((await takes.unfinished(PROJECT)).map(({ id, roles }) => ({ id, roles })), [{ id: TAKE, roles: ['camera'] }]);
  // The project could not take it: the recording must still be there, and no half result.
  await assert.rejects(takes.finish(PROJECT, TAKE, () => Promise.reject(new Error('no'))), /no/);
  assert.equal((await takes.unfinished(PROJECT)).length, 1);
  assert.deepEqual(await readdir(join(dir, 'recordings', PROJECT)), ['unfinished']);

  const [saved] = await takes.finish(PROJECT, TAKE, (files) => Promise.resolve(files));
  assert.equal(saved!.role, 'camera');
  assert.match(saved!.asset, /Camera 1\.mp4$/);
  const facts = await probeMedia(saved!.asset);
  assert.equal(facts.width, 240);
  assert.ok(Math.abs(facts.durationSeconds! - 2) < 0.15);
  assert.deepEqual(await takes.unfinished(PROJECT), []);
  assert.ok((await stat(saved!.asset)).size > 0);
});

it('refuses ids, parts and data that it did not ask for', async () => {
  const takes = new LocalTakes(await mkdtemp(join(tmpdir(), 'acp-take-')));
  await assert.rejects(takes.begin(PROJECT, '../../out', [camera]), /Invalid recording/);
  await assert.rejects(takes.begin(PROJECT, TAKE, [{ ...camera, role: '../x' }]), /Invalid recording/);
  await takes.begin(PROJECT, TAKE, [camera]);
  await assert.rejects(takes.append(PROJECT, TAKE, 'screen', new Uint8Array(4)), /Invalid recording/);
  await assert.rejects(takes.append(PROJECT, TAKE, 'camera', 'text'), /Invalid recording/);
  await assert.rejects(takes.finish(PROJECT, TAKE, (files) => Promise.resolve(files)), /Nothing was recorded/);
  assert.equal(await takes.raw(PROJECT, TAKE, '../take.json'), null);
});
