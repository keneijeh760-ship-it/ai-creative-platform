import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { encodeWav } from '@acp/media-local';
import { keepRecording, parseRecording } from './local-recordings';

const data = encodeWav([new Float32Array(480).fill(0.2)], 48_000);

it('keeps every recording in its own file', async () => {
  const folder = join(await mkdtemp(join(tmpdir(), 'acp-rec-')), 'project');
  const first = await keepRecording(parseRecording({ name: 'Voiceover 1', data }), folder);
  const second = await keepRecording(parseRecording({ name: 'Voiceover 1', data }), folder);
  assert.notEqual(first, second);
  assert.deepEqual((await readdir(folder)).sort(), ['Voiceover 1 (2).wav', 'Voiceover 1.wav']);
  assert.deepEqual(new Uint8Array(await readFile(first)), data);
});

it('refuses names that leave the folder and data that is not sound', () => {
  for (const name of ['../up', 'a/b', 'a\\b', 'C:x', '', ' x', 'x.', 'x'.repeat(99), 5]) assert.throws(() => parseRecording({ name, data }), /usable name/);
  for (const bad of [new Uint8Array(100), 'text', null, data.subarray(0, 60)]) assert.throws(() => parseRecording({ name: 'Voiceover 1', data: bad }), /damaged/);
  assert.throws(() => parseRecording(null));
});
