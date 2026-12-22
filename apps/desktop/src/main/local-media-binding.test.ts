import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import { inspectMediaFile } from './local-media-binding';
import { LocalMediaStore } from './local-media';

const execFileAsync = promisify(execFile);
const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

async function makeClip(path: string, duration = 2): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `testsrc2=size=320x240:rate=30:duration=${duration}`,
    '-c:v',
    'libx264',
    path,
  ]);
}

describe('local media binding reliability', () => {
  it('detects available, missing, unreadable, and unsupported sources', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-media-bind-'));
    const clip = join(dir, 'clip.mp4');
    await makeClip(clip);
    assert.equal((await inspectMediaFile(clip)).status, 'available');
    assert.equal((await inspectMediaFile(join(dir, 'gone.mp4'))).status, 'missing');
    const broken = join(dir, 'broken.mp4');
    await writeFile(broken, 'not-a-video', 'utf8');
    assert.equal((await inspectMediaFile(broken)).status, 'unreadable');
    const text = join(dir, 'notes.txt');
    await writeFile(text, 'hello', 'utf8');
    assert.equal((await inspectMediaFile(text)).status, 'unsupported');
  });

  it('relinks the same file, rejects the wrong kind, and keeps the previous reference on failure', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-media-relink-'));
    const store = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
    await store.init();
    const original = join(dir, 'clip.mp4');
    await makeClip(original);
    const [imported] = await store.importPaths(PROJECT_ID, [original]);
    assert.ok(imported);
    const moved = join(dir, 'moved.mp4');
    const { rename } = await import('node:fs/promises');
    await rename(original, moved);
    assert.equal((await store.list(PROJECT_ID))[0]?.bindingStatus, 'missing');

    const wrong = join(dir, 'tone.wav');
    await execFileAsync('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', wrong]);
    await assert.rejects(() => store.relinkLocalProjectFromPath(PROJECT_ID, imported.id, wrong), /kind/);
    assert.equal((await store.list(PROJECT_ID))[0]?.bindingStatus, 'missing');

    const different = join(dir, 'other.mp4');
    await makeClip(different, 3);
    const uncertain = await store.relinkLocalProjectFromPath(PROJECT_ID, imported.id, different);
    assert.equal(uncertain.status, 'needs_confirmation');
    assert.equal((await store.list(PROJECT_ID))[0]?.bindingStatus, 'missing');

    const relinked = await store.relinkLocalProjectFromPath(PROJECT_ID, imported.id, moved);
    assert.equal(relinked.status, 'relinked');
    if (relinked.status === 'relinked') {
      assert.equal(relinked.asset.id, imported.id);
      assert.equal(relinked.asset.bindingStatus, 'available');
    }
    const restarted = new LocalMediaStore(join(dir, 'bindings'), join(dir, 'cache'));
    await restarted.init();
    assert.equal((await restarted.list(PROJECT_ID))[0]?.id, imported.id);
    assert.equal((await restarted.list(PROJECT_ID))[0]?.bindingStatus, 'available');
  });
});
