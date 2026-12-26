import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SOUND_EFFECTS } from '@acp/media-local';
import { keepSound } from './local-sounds';

test('a sound is copied out of the app once and then left alone', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'acp-sounds-'));
  try {
    const sound = SOUND_EFFECTS[0]!;
    await writeFile(join(folder, `${sound.id}.wav`), 'first');
    const path = await keepSound(sound, folder, join(folder, 'kept'));
    assert.equal(path, join(folder, 'kept', `${sound.label}.wav`));
    assert.equal(await readFile(path, 'utf8'), 'first');
    await writeFile(join(folder, `${sound.id}.wav`), 'a later version');
    await keepSound(sound, folder, join(folder, 'kept'));
    assert.equal(await readFile(path, 'utf8'), 'first');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
