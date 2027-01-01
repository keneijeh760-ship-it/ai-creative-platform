import assert from 'node:assert/strict';
import { promises as fs, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { FreeFontFiles } from './free-font';

it('downloads a font of the list once, and refuses anything else', async () => {
  const folder = await fs.mkdtemp(join(tmpdir(), 'free-fonts-'));
  const font = readFileSync(join(import.meta.dirname, '../../../../packages/media-local/fonts/Anton-Regular.ttf'));
  const asked: string[] = [];
  let answer = () => new Response(new Uint8Array(font));
  const files = new FreeFontFiles(folder, async (url) => (asked.push(url), answer()));
  try {
    assert.equal((await files.get('italiana', 400)).length, font.length);
    assert.equal((await files.get('italiana', 400)).length, font.length);
    assert.deepEqual(asked, ['https://cdn.jsdelivr.net/fontsource/fonts/italiana@latest/latin-400-normal.ttf']);
    await assert.rejects(files.get('../../secret', 400), /not in the list/);
    answer = () => new Response('<html>not a font</html>');
    await assert.rejects(files.get('lobster', 400), /font/i);
    answer = () => new Response('', { status: 404 });
    await assert.rejects(files.get('lobster', 400), /could not be downloaded/);
    assert.deepEqual(await fs.readdir(folder), ['italiana-400.ttf']);
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
});
