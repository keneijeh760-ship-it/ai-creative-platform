import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SplitSetup } from './split-setup';

const file = (name: string, text: string) => ({ name, url: `https://example.test/${name}`, sizeBytes: Buffer.byteLength(text), sha256: createHash('sha256').update(text).digest('hex') });
const setup = (folder: string, answer: (url: string) => Response) => new SplitSetup({ folder, program: folder, worker: join(folder, 'none.js'), models: [file('voice.onnx', 'the voice'), file('music.onnx', 'the music!')], fetch: async (url) => answer(url) });

test('what separates sound is used only when it arrived whole, and can be fetched again', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'acp-split-'));
  try {
    const broken = setup(folder, (url) => new Response(url.includes('voice') ? 'the voice' : 'tampered!!'));
    assert.equal((await broken.status()).phase, 'missing');
    await assert.rejects(broken.split('a', 'b', 'voice'), /download/);
    broken.start();
    assert.equal((await broken.status()).phase, 'downloading');
    await broken.settled();
    const after = await broken.status();
    assert.equal(after.phase, 'missing');
    assert.match(after.error ?? '', /not complete/);
    assert.deepEqual(await readdir(folder), ['voice.onnx']);

    const down = setup(folder, () => new Response('gone', { status: 503 }));
    down.start();
    await down.settled();
    assert.match((await down.status()).error ?? '', /503/);

    const asked: string[] = [];
    const good = setup(folder, (url) => (asked.push(url), new Response('the music!')));
    good.start();
    await good.settled();
    assert.equal((await good.status()).phase, 'ready');
    // What had arrived is not fetched twice.
    assert.equal(asked.length, 1);
    assert.equal(await readFile(join(folder, 'music.onnx'), 'utf8'), 'the music!');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
